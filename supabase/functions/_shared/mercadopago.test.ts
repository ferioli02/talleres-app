/// <reference types="node" />
import { createHmac } from 'crypto';

import { armarPreferencia, crearPago, procesarAviso, verificarFirma } from './mercadopago';

const SECRETO = 'clave-de-avisos';
const INTENTO = '6c41a74b-69b5-49b7-aaba-3d4666fb1cbe';

// Firma calculada aparte (con node:crypto), como la arma Mercado Pago.
const firmar = (manifiesto: string, secreto = SECRETO) => createHmac('sha256', secreto).update(manifiesto).digest('hex');
const cabecera = (ts: string, v1: string) => `ts=${ts},v1=${v1}`;

describe('verificarFirma', () => {
  const ts = '1704908010';

  it('acepta la firma del manifiesto id;request-id;ts', async () => {
    const v1 = firmar(`id:123456;request-id:req-1;ts:${ts};`);
    expect(await verificarFirma({ xSignature: cabecera(ts, v1), xRequestId: 'req-1', dataId: '123456', secret: SECRETO })).toBe(true);
  });

  it('con espacios en la cabecera y data.id alfanumérico (va en minúsculas)', async () => {
    const v1 = firmar(`id:abc123;request-id:req-1;ts:${ts};`);
    expect(await verificarFirma({ xSignature: ` ts=${ts} , v1=${v1}`, xRequestId: 'req-1', dataId: 'ABC123', secret: SECRETO })).toBe(true);
  });

  it('sin x-request-id, se saca del manifiesto', async () => {
    const v1 = firmar(`id:123456;ts:${ts};`);
    expect(await verificarFirma({ xSignature: cabecera(ts, v1), xRequestId: null, dataId: '123456', secret: SECRETO })).toBe(true);
  });

  it('rechaza: otro secreto, otro id, otra fecha, cabecera vacía o sin v1', async () => {
    const v1 = firmar(`id:123456;request-id:req-1;ts:${ts};`);
    const base = { xRequestId: 'req-1', dataId: '123456', secret: SECRETO };
    expect(await verificarFirma({ ...base, xSignature: cabecera(ts, v1), secret: 'otra' })).toBe(false);
    expect(await verificarFirma({ ...base, xSignature: cabecera(ts, v1), dataId: '999' })).toBe(false);
    expect(await verificarFirma({ ...base, xSignature: cabecera(ts, v1), xRequestId: 'req-2' })).toBe(false);
    expect(await verificarFirma({ ...base, xSignature: cabecera('1704908011', v1) })).toBe(false);
    expect(await verificarFirma({ ...base, xSignature: null })).toBe(false);
    expect(await verificarFirma({ ...base, xSignature: `ts=${ts}` })).toBe(false);
  });
});

describe('armarPreferencia', () => {
  it('un ítem por cargo en pesos, el intento como referencia, avisos, vuelta a /familia/pago y vencimiento', () => {
    const p = armarPreferencia(
      { id: INTENTO, vence_en: '2026-11-28T15:30:00.123456+00:00' },
      [
        { id: 1, concepto: 'Cuota marzo 2099', monto: 1000 },
        { id: 2, concepto: 'Seguro', monto: 500.5 },
      ],
      { app: 'https://talleres.app', aviso: 'https://x.supabase.co/functions/v1/aviso-mp' },
    );
    const vuelta = `https://talleres.app/familia/pago?intento=${INTENTO}`;
    expect(p).toEqual({
      items: [
        { id: '1', title: 'Cuota marzo 2099', quantity: 1, unit_price: 1000, currency_id: 'ARS' },
        { id: '2', title: 'Seguro', quantity: 1, unit_price: 500.5, currency_id: 'ARS' },
      ],
      external_reference: INTENTO,
      notification_url: 'https://x.supabase.co/functions/v1/aviso-mp?source_news=webhooks',
      back_urls: { success: vuelta, pending: vuelta, failure: vuelta },
      auto_return: 'approved',
      // se aprueba o se rechaza en el momento, sin quedar pendiente
      binary_mode: true,
      // sin medios que no se acreditan al instante (Rapipago, Pago Fácil, cajeros)
      payment_methods: { excluded_payment_types: [{ id: 'ticket' }, { id: 'atm' }] },
      expires: true,
      expiration_date_to: '2026-11-28T15:30:00.123Z',
    });
  });
});

// Mercado Pago y la base simulados: cada llamada se anota y responde lo que diga la prueba.
function simular(respuestas: Record<string, { status: number; cuerpo: unknown }>) {
  const llamadas: { url: string; init?: RequestInit }[] = [];
  const fetchFalso = jest.fn(async (url: string, init?: RequestInit) => {
    llamadas.push({ url, init });
    const clave = Object.keys(respuestas).find((k) => url.includes(k));
    const r = clave ? respuestas[clave] : { status: 500, cuerpo: {} };
    return new Response(JSON.stringify(r.cuerpo), { status: r.status });
  });
  return { fetch: fetchFalso as unknown as typeof fetch, llamadas };
}

describe('procesarAviso', () => {
  const ts = '1704908010';
  const aviso = (dataId = '123', v1 = firmar(`id:${dataId};request-id:req-1;ts:${ts};`)) => ({
    consulta: new URLSearchParams({ 'data.id': dataId, type: 'payment' }),
    cuerpo: { type: 'payment', action: 'payment.updated', data: { id: dataId } },
    cabeceras: new Headers({ 'x-signature': cabecera(ts, v1), 'x-request-id': 'req-1' }),
  });
  const secretos = { accessToken: 'TEST-token', webhookSecret: SECRETO };
  const pago = (o: object = {}) => ({ id: 123, status: 'approved', transaction_amount: 1500, currency_id: 'ARS', external_reference: INTENTO, ...o });

  it('aprobado: consulta el pago con el token y confirma con lo que dice Mercado Pago', async () => {
    const { fetch, llamadas } = simular({ '/v1/payments/123': { status: 200, cuerpo: pago() } });
    const confirmar = jest.fn(async () => {});
    expect(await procesarAviso({ ...aviso(), fetch, secretos, confirmar })).toBe(200);
    expect(llamadas[0].url).toBe('https://api.mercadopago.com/v1/payments/123');
    expect(new Headers(llamadas[0].init?.headers).get('authorization')).toBe('Bearer TEST-token');
    expect(confirmar).toHaveBeenCalledWith({ intento: INTENTO, pagoMp: '123', monto: 1500, estado: 'approved' });
  });

  it('rechazado: confirma con el estado rechazado', async () => {
    const { fetch } = simular({ '/v1/payments/123': { status: 200, cuerpo: pago({ status: 'rejected' }) } });
    const confirmar = jest.fn(async () => {});
    expect(await procesarAviso({ ...aviso(), fetch, secretos, confirmar })).toBe(200);
    expect(confirmar).toHaveBeenCalledWith(expect.objectContaining({ estado: 'rejected' }));
  });

  it('en otra moneda manda el monto vacío (la base no lo acredita)', async () => {
    const { fetch } = simular({ '/v1/payments/123': { status: 200, cuerpo: pago({ currency_id: 'USD' }) } });
    const confirmar = jest.fn(async () => {});
    await procesarAviso({ ...aviso(), fetch, secretos, confirmar });
    expect(confirmar).toHaveBeenCalledWith(expect.objectContaining({ monto: null }));
  });

  it('pago inexistente: responde 200 y no confirma nada', async () => {
    const { fetch } = simular({ '/v1/payments/123': { status: 404, cuerpo: { message: 'not found' } } });
    const confirmar = jest.fn(async () => {});
    expect(await procesarAviso({ ...aviso(), fetch, secretos, confirmar })).toBe(200);
    expect(confirmar).not.toHaveBeenCalled();
  });

  it('una referencia que no es un intento nuestro se ignora', async () => {
    const { fetch } = simular({ '/v1/payments/123': { status: 200, cuerpo: pago({ external_reference: 'otra-cosa' }) } });
    const confirmar = jest.fn(async () => {});
    expect(await procesarAviso({ ...aviso(), fetch, secretos, confirmar })).toBe(200);
    expect(confirmar).not.toHaveBeenCalled();
  });

  it('si Mercado Pago falla, responde error para que lo reintente', async () => {
    const { fetch } = simular({ '/v1/payments/123': { status: 500, cuerpo: {} } });
    const confirmar = jest.fn(async () => {});
    expect(await procesarAviso({ ...aviso(), fetch, secretos, confirmar })).toBe(502);
    expect(confirmar).not.toHaveBeenCalled();
  });

  it('firma mala: 401, no consulta a Mercado Pago y deja aviso en el log sin datos sensibles', async () => {
    const log = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { fetch, llamadas } = simular({});
    const confirmar = jest.fn(async () => {});
    const malo = firmar('otra cosa');
    expect(await procesarAviso({ ...aviso('123', malo), fetch, secretos, confirmar })).toBe(401);
    expect(llamadas).toHaveLength(0);
    expect(confirmar).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith('aviso-mp: firma inválida');
    const escrito = JSON.stringify(log.mock.calls);
    for (const dato of [SECRETO, 'TEST-token', malo]) expect(escrito).not.toContain(dato);
    log.mockRestore();
  });

  it('un aviso de pago sin data.id en la dirección: 200, no consulta y deja aviso en el log', async () => {
    const log = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { fetch, llamadas } = simular({});
    const confirmar = jest.fn(async () => {});
    // sin data.id el id sale del manifiesto
    const a = aviso('', firmar(`request-id:req-1;ts:${ts};`));
    expect(await procesarAviso({ ...a, consulta: new URLSearchParams({ type: 'payment' }), fetch, secretos, confirmar })).toBe(200);
    expect(llamadas).toHaveLength(0);
    expect(log).toHaveBeenCalledWith('aviso-mp: aviso de pago sin data.id');
    log.mockRestore();
  });

  it('un aviso que no es de pagos responde 200 sin consultar', async () => {
    const { fetch, llamadas } = simular({});
    const confirmar = jest.fn(async () => {});
    const a = aviso();
    expect(await procesarAviso({ ...a, cuerpo: { ...a.cuerpo, type: 'merchant_order' }, fetch, secretos, confirmar })).toBe(200);
    expect(llamadas).toHaveLength(0);
  });
});

describe('crearPago', () => {
  const entorno = {
    supabaseUrl: 'https://x.supabase.co',
    serviceKey: 'service-key',
    accessToken: 'TEST-token',
    appUrl: 'https://talleres.app',
  };
  const cabeceras = new Headers({ authorization: 'Bearer jwt-del-usuario', apikey: 'sb_publishable_x' });
  const cuerpo = { chico: 'c1', cargos: [1, 2] };
  const inicio = { intento: INTENTO, total: 1500, items: [{ id: 1, concepto: 'Cuota', monto: 1500 }], vence_en: '2026-11-28T15:30:00Z' };
  const preferencia = { id: 'pref-1', init_point: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-1' };

  it('inicia como el usuario, crea la preferencia, la guarda como servidor y devuelve el link', async () => {
    const { fetch, llamadas } = simular({
      '/rpc/iniciar_pago': { status: 200, cuerpo: [inicio] },
      '/checkout/preferences': { status: 201, cuerpo: preferencia },
      '/rpc/guardar_preferencia': { status: 200, cuerpo: null },
    });
    expect(await crearPago({ cuerpo, cabeceras, fetch, entorno })).toEqual({ status: 200, cuerpo: { url: preferencia.init_point } });

    const [rpc, mp, guardar] = llamadas;
    expect(rpc.url).toBe('https://x.supabase.co/rest/v1/rpc/iniciar_pago');
    expect(new Headers(rpc.init?.headers).get('authorization')).toBe('Bearer jwt-del-usuario');
    expect(new Headers(rpc.init?.headers).get('apikey')).toBe('sb_publishable_x');
    expect(JSON.parse(rpc.init?.body as string)).toEqual({ p_chico: 'c1', p_cargos: [1, 2] });

    expect(mp.url).toBe('https://api.mercadopago.com/checkout/preferences');
    expect(new Headers(mp.init?.headers).get('authorization')).toBe('Bearer TEST-token');
    const pref = JSON.parse(mp.init?.body as string);
    expect(pref.external_reference).toBe(INTENTO);
    expect(pref.notification_url).toBe('https://x.supabase.co/functions/v1/aviso-mp?source_news=webhooks');

    expect(guardar.url).toBe('https://x.supabase.co/rest/v1/rpc/guardar_preferencia');
    expect(new Headers(guardar.init?.headers).get('apikey')).toBe('service-key');
    expect(JSON.parse(guardar.init?.body as string)).toEqual({ p_intento: INTENTO, p_preferencia: 'pref-1' });
  });

  it('si la base rechaza (no es responsable, cargo en curso), devuelve ese mensaje y no llama a Mercado Pago', async () => {
    const { fetch, llamadas } = simular({
      '/rpc/iniciar_pago': { status: 400, cuerpo: { code: 'P0001', message: 'Ese cargo tiene un pago con Mercado Pago en curso. Probá en 30 minutos.' } },
    });
    expect(await crearPago({ cuerpo, cabeceras, fetch, entorno })).toEqual({
      status: 400,
      cuerpo: { error: 'Ese cargo tiene un pago con Mercado Pago en curso. Probá en 30 minutos.' },
    });
    expect(llamadas).toHaveLength(1);
  });

  it('otro error de la base no muestra el detalle', async () => {
    const { fetch } = simular({ '/rpc/iniciar_pago': { status: 401, cuerpo: { code: 'PGRST301', message: 'JWT expired' } } });
    expect(await crearPago({ cuerpo, cabeceras, fetch, entorno })).toEqual({
      status: 400,
      cuerpo: { error: 'No se pudo completar. Probá de nuevo en un rato.' },
    });
  });

  it('datos mal formados: 400 sin llamar a nadie', async () => {
    const { fetch, llamadas } = simular({});
    for (const malo of [null, {}, { chico: 'c1', cargos: 'x' }, { chico: 1, cargos: [1] }, { chico: 'c1', cargos: [1.5] }]) {
      expect((await crearPago({ cuerpo: malo, cabeceras, fetch, entorno })).status).toBe(400);
    }
    expect(llamadas).toHaveLength(0);
  });

  it('si Mercado Pago falla, libera el intento (preferencia vacía) y avisa', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { fetch, llamadas } = simular({
      '/rpc/iniciar_pago': { status: 200, cuerpo: [inicio] },
      '/checkout/preferences': { status: 500, cuerpo: {} },
      '/rpc/guardar_preferencia': { status: 200, cuerpo: null },
    });
    expect(await crearPago({ cuerpo, cabeceras, fetch, entorno })).toEqual({
      status: 502,
      cuerpo: { error: 'No pudimos conectar con Mercado Pago. Probá de nuevo en un rato.' },
    });
    expect(JSON.parse(llamadas[2].init?.body as string)).toEqual({ p_intento: INTENTO, p_preferencia: null });
    // el log del servidor no lleva el token
    expect(JSON.stringify(log.mock.calls)).not.toContain('TEST-token');
    log.mockRestore();
  });
});
