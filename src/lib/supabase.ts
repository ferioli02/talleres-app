import { createClient } from '@supabase/supabase-js';

import { leerConfigPublica } from './config';

const config = leerConfigPublica({
  EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
});

// Dónde se guarda la sesión (cookies protegidas en la web, almacenamiento seguro en el celular)
// se define en la tarea S1-2. Hasta entonces no se guarda.
export const supabase = createClient(config.supabaseUrl, config.supabasePublishableKey, {
  auth: { persistSession: false },
});
