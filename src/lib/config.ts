// Lee la configuración pública de la app.
// Solo van acá valores PÚBLICOS (prefijo EXPO_PUBLIC_): quedan dentro de la app y cualquiera los puede ver.
// Las claves secretas (Mercado Pago, service_role) viven solo en el servidor. Ver SEGURIDAD.md, reglas 1 y 3.

export type ConfigPublica = {
  supabaseUrl: string;
  supabasePublishableKey: string;
};

type Entorno = Record<string, string | undefined>;

export function leerConfigPublica(entorno: Entorno): ConfigPublica {
  const supabaseUrl = entorno.EXPO_PUBLIC_SUPABASE_URL;
  const supabasePublishableKey = entorno.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  const faltan = [
    !supabaseUrl && 'EXPO_PUBLIC_SUPABASE_URL',
    !supabasePublishableKey && 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  ].filter(Boolean);
  if (faltan.length > 0) {
    throw new Error(`Faltan variables en el archivo .env: ${faltan.join(', ')}. Copiá .env.example a .env y completalas.`);
  }

  // Una clave con permisos de administrador nunca puede estar en la app.
  if (/service_role|^sb_secret_/.test(supabasePublishableKey!)) {
    throw new Error('La clave de Supabase de la app tiene que ser la pública (publishable), nunca la secreta.');
  }

  return { supabaseUrl: supabaseUrl!, supabasePublishableKey: supabasePublishableKey! };
}
