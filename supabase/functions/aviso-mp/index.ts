// Recibe los avisos (webhooks) de Mercado Pago. Sin JWT: la confianza sale de la firma x-signature.
// Secretos: MP_ACCESS_TOKEN y MP_WEBHOOK_SECRET. SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase.
import { procesarAviso, rpc } from '../_shared/mercadopago.ts';

Deno.serve(async (req) => {
  const url = Deno.env.get('SUPABASE_URL')!;
  const clave = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  try {
    const status = await procesarAviso({
      consulta: new URL(req.url).searchParams,
      cuerpo: await req.json().catch(() => null),
      cabeceras: req.headers,
      fetch,
      secretos: { accessToken: Deno.env.get('MP_ACCESS_TOKEN')!, webhookSecret: Deno.env.get('MP_WEBHOOK_SECRET')! },
      confirmar: async ({ intento, pagoMp, monto, estado }) => {
        const r = await rpc(
          fetch,
          url,
          'confirmar_pago_mp',
          { p_intento: intento, p_pago_mp: pagoMp, p_monto: monto, p_estado: estado },
          clave,
          `Bearer ${clave}`,
        );
        if (!r.ok) throw new Error(`confirmar_pago_mp respondió ${r.status}`);
      },
    });
    return new Response(null, { status });
  } catch (e) {
    // 500: Mercado Pago lo vuelve a mandar más tarde
    console.error('aviso-mp falló:', e instanceof Error ? e.message : 'error desconocido');
    return new Response(null, { status: 500 });
  }
});
