// Lógica de Mercado Pago de las Edge Functions, sin APIs de Deno: se prueba con Jest (fetch inyectado, Web Crypto).
// Documentación usada:
// - Avisos y firma x-signature: https://www.mercadopago.com.ar/developers/es/docs/checkout-pro/payment-notifications
//   y https://www.mercadopago.com/developers/es/docs/your-integrations/notifications/webhooks
// - Preferencias de Checkout Pro: https://www.mercadopago.com.ar/developers/es/reference/preferences/_checkout_preferences/post
// - Consultar un pago: https://www.mercadopago.com.ar/developers/es/reference/payments/_payments_id/get

const MP = 'https://api.mercadopago.com';
const GENERICO = 'No se pudo completar. Probá de nuevo en un rato.';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Fetch = typeof fetch;
export type Item = { id: number; concepto: string; monto: number };

// Manifiesto "id:[data.id];request-id:[x-request-id];ts:[ts];" firmado con HMAC-SHA256 (hex) y la clave de avisos.
// Lo que no viene se saca del manifiesto; el data.id alfanumérico va en minúsculas.
export async function verificarFirma({
  xSignature,
  xRequestId,
  dataId,
  secret,
}: {
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string | null;
  secret: string;
}): Promise<boolean> {
  const partes = Object.fromEntries((xSignature ?? '').split(',').map((p) => p.split('=').map((x) => x.trim())));
  const { ts, v1 } = partes as Record<string, string | undefined>;
  if (!ts || !v1) return false;
  const manifiesto = `${dataId ? `id:${dataId.toLowerCase()};` : ''}${xRequestId ? `request-id:${xRequestId};` : ''}ts:${ts};`;
  const clave = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const firma = new Uint8Array(await crypto.subtle.sign('HMAC', clave, new TextEncoder().encode(manifiesto)));
  const esperada = Array.from(firma, (b) => b.toString(16).padStart(2, '0')).join('');
  // comparación de tiempo constante
  if (esperada.length !== v1.length) return false;
  let distinto = 0;
  for (let i = 0; i < esperada.length; i++) distinto |= esperada.charCodeAt(i) ^ v1.charCodeAt(i);
  return distinto === 0;
}

export function armarPreferencia(intento: { id: string; vence_en: string }, items: Item[], urls: { app: string; aviso: string }) {
  const vuelta = `${urls.app}/familia/pago?intento=${intento.id}`;
  return {
    items: items.map((i) => ({ id: String(i.id), title: i.concepto, quantity: 1, unit_price: i.monto, currency_id: 'ARS' })),
    external_reference: intento.id,
    // source_news=webhooks: que mande solo avisos con firma (no los IPN viejos)
    notification_url: `${urls.aviso}?source_news=webhooks`,
    back_urls: { success: vuelta, pending: vuelta, failure: vuelta },
    auto_return: 'approved',
    // se aprueba o se rechaza en el momento, sin quedar pendiente
    binary_mode: true,
    // solo medios que se acreditan al instante: sin Rapipago, Pago Fácil ni cajeros
    payment_methods: { excluded_payment_types: [{ id: 'ticket' }, { id: 'atm' }] },
    expires: true,
    expiration_date_to: new Date(intento.vence_en).toISOString(),
  };
}

type Confirmar = (d: { intento: string; pagoMp: string; monto: number | null; estado: string }) => Promise<void>;

// Devuelve el código HTTP para Mercado Pago: 200 aunque no haya nada que hacer, 401 si la firma no vale,
// 502 si no se pudo consultar el pago (Mercado Pago reintenta). Si confirmar falla, el error sube.
export async function procesarAviso({
  consulta,
  cuerpo,
  cabeceras,
  fetch,
  secretos,
  confirmar,
}: {
  consulta: URLSearchParams;
  cuerpo: { type?: string } | null;
  cabeceras: Headers;
  fetch: Fetch;
  secretos: { accessToken: string; webhookSecret: string };
  confirmar: Confirmar;
}): Promise<number> {
  const dataId = consulta.get('data.id');
  const firmaOk = await verificarFirma({
    xSignature: cabeceras.get('x-signature'),
    xRequestId: cabeceras.get('x-request-id'),
    dataId,
    secret: secretos.webhookSecret,
  });
  // en el log, sin la firma, la clave ni el token
  if (!firmaOk) {
    console.warn('aviso-mp: firma inválida');
    return 401;
  }
  if (cuerpo?.type !== 'payment') return 200;
  if (!dataId) {
    console.warn('aviso-mp: aviso de pago sin data.id');
    return 200;
  }

  const r = await fetch(`${MP}/v1/payments/${encodeURIComponent(dataId)}`, {
    headers: { Authorization: `Bearer ${secretos.accessToken}` },
  });
  if (r.status === 404) return 200;
  if (!r.ok) return 502;
  const pago = await r.json();
  if (typeof pago.external_reference !== 'string' || !UUID.test(pago.external_reference)) return 200;
  await confirmar({
    intento: pago.external_reference,
    pagoMp: String(pago.id),
    monto: pago.currency_id === 'ARS' ? pago.transaction_amount : null,
    estado: pago.status,
  });
  return 200;
}

// Una función de la base por la API REST (PostgREST).
export function rpc(fetch: Fetch, supabaseUrl: string, nombre: string, args: object, apikey: string, authorization: string) {
  return fetch(`${supabaseUrl}/rest/v1/rpc/${nombre}`, {
    method: 'POST',
    headers: { apikey, Authorization: authorization, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
}

type Entorno = { supabaseUrl: string; serviceKey: string; accessToken: string; appUrl: string };

// Inicia como el usuario (su JWT), crea la preferencia y la guarda como servidor.
export async function crearPago({
  cuerpo,
  cabeceras,
  fetch,
  entorno,
}: {
  cuerpo: unknown;
  cabeceras: Headers;
  fetch: Fetch;
  entorno: Entorno;
}): Promise<{ status: number; cuerpo: { url: string } | { error: string } }> {
  const { chico, cargos } = (cuerpo ?? {}) as { chico?: unknown; cargos?: unknown };
  if (typeof chico !== 'string' || !Array.isArray(cargos) || !cargos.every(Number.isInteger)) {
    return { status: 400, cuerpo: { error: 'Revisá qué cargos querés pagar.' } };
  }
  const comoServidor = (nombre: string, args: object) =>
    rpc(fetch, entorno.supabaseUrl, nombre, args, entorno.serviceKey, `Bearer ${entorno.serviceKey}`);

  const r = await rpc(fetch, entorno.supabaseUrl, 'iniciar_pago', { p_chico: chico, p_cargos: cargos }, cabeceras.get('apikey') ?? '', cabeceras.get('authorization') ?? '');
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    // los errores de las funciones de la base (P0001) ya están escritos para el usuario
    return { status: 400, cuerpo: { error: e.code === 'P0001' ? e.message : GENERICO } };
  }
  const [inicio] = (await r.json()) as { intento: string; items: Item[]; vence_en: string }[];

  const preferencia = armarPreferencia({ id: inicio.intento, vence_en: inicio.vence_en }, inicio.items, {
    app: entorno.appUrl,
    aviso: `${entorno.supabaseUrl}/functions/v1/aviso-mp`,
  });
  const mp = await fetch(`${MP}/checkout/preferences`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${entorno.accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(preferencia),
  });
  if (!mp.ok) {
    console.error('crear-pago: Mercado Pago respondió', mp.status);
    await comoServidor('guardar_preferencia', { p_intento: inicio.intento, p_preferencia: null });
    return { status: 502, cuerpo: { error: 'No pudimos conectar con Mercado Pago. Probá de nuevo en un rato.' } };
  }
  const { id, init_point } = await mp.json();
  const guardada = await comoServidor('guardar_preferencia', { p_intento: inicio.intento, p_preferencia: id });
  if (!guardada.ok) console.error('crear-pago: no se guardó la preferencia', guardada.status);
  return { status: 200, cuerpo: { url: init_point } };
}
