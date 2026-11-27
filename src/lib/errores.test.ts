import { mensajeDeError } from './errores';

const GENERICO = 'No se pudo completar. Probá de nuevo en un rato.';

describe('mensajeDeError', () => {
  it('traduce los errores comunes de entrar y registrarse', () => {
    expect(mensajeDeError({ message: 'Invalid login credentials' })).toBe('El mail o la contraseña no son correctos.');
    expect(mensajeDeError({ message: 'User already registered' })).toBe('Ya hay una cuenta con ese mail. Probá entrar.');
    expect(mensajeDeError({ message: 'Password should be at least 6 characters.' })).toBe(
      'La contraseña tiene que tener al menos 8 caracteres.',
    );
    expect(mensajeDeError({ message: 'Email not confirmed' })).toBe('Todavía no confirmaste tu mail. Revisá tu correo.');
  });
  it('avisa cuando la verificación en dos pasos no está habilitada en Supabase', () => {
    expect(mensajeDeError({ message: 'MFA enroll is disabled for TOTP' })).toBe(
      'La verificación en dos pasos no está habilitada. Activala en Supabase (Authentication, Multi-Factor) y probá de nuevo.',
    );
  });
  it('deja pasar el mensaje de las funciones de la base (código P0001)', () => {
    expect(mensajeDeError({ message: 'No tenés permiso para hacer esto.', code: 'P0001' })).toBe(
      'No tenés permiso para hacer esto.',
    );
  });
  it('cualquier otro error muestra el mensaje genérico', () => {
    expect(mensajeDeError({ message: 'fetch failed' })).toBe(GENERICO);
    expect(mensajeDeError(null)).toBe(GENERICO);
  });
});
