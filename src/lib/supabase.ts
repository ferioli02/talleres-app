import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import { leerConfigPublica } from './config';

const config = leerConfigPublica({
  EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
});

// En la web la sesión se guarda con el almacenamiento por defecto de Supabase.
// En el celular todavía no se guarda: se resuelve en el sprint de las apps.
export const supabase = createClient(config.supabaseUrl, config.supabasePublishableKey, {
  auth: { persistSession: Platform.OS === 'web' },
});
