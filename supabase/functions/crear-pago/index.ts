// Recibe { chico, cargos } con el JWT del usuario y devuelve { url } para pagar en Mercado Pago.
// Secretos: MP_ACCESS_TOKEN y APP_URL (la dirección de la app web). SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase.
import { crearPago } from '../_shared/mercadopago.ts';

// La app web llama desde otro dominio.
const cors = {
  'Access-Control-Allow-Origin': Deno.env.get('APP_URL') ?? '',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: cors });
  try {
    const r = await crearPago({
      cuerpo: await req.json().catch(() => null),
      cabeceras: req.headers,
      fetch,
      entorno: {
        supabaseUrl: Deno.env.get('SUPABASE_URL')!,
        serviceKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
        accessToken: Deno.env.get('MP_ACCESS_TOKEN')!,
        appUrl: Deno.env.get('APP_URL')!,
      },
    });
    return Response.json(r.cuerpo, { status: r.status, headers: cors });
  } catch (e) {
    console.error('crear-pago falló:', e instanceof Error ? e.message : 'error desconocido');
    return Response.json({ error: 'No se pudo completar. Probá de nuevo en un rato.' }, { status: 500, headers: cors });
  }
});
