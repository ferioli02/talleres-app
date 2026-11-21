import { leerConfigPublica } from './config';

const url = 'https://ejemplo.supabase.co';

describe('leerConfigPublica', () => {
  it('devuelve la configuración cuando están las dos variables', () => {
    const config = leerConfigPublica({
      EXPO_PUBLIC_SUPABASE_URL: url,
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc',
    });
    expect(config).toEqual({ supabaseUrl: url, supabasePublishableKey: 'sb_publishable_abc' });
  });

  it('avisa qué variable falta', () => {
    expect(() => leerConfigPublica({ EXPO_PUBLIC_SUPABASE_URL: url })).toThrow(
      'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    );
  });

  it('rechaza una clave secreta de Supabase', () => {
    expect(() =>
      leerConfigPublica({ EXPO_PUBLIC_SUPABASE_URL: url, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_xyz' }),
    ).toThrow('pública');
  });
});
