const GENERICO = 'No se pudo completar. Probá de nuevo en un rato.';

const traducciones: [RegExp, string][] = [
  [/invalid login credentials/i, 'El mail o la contraseña no son correctos.'],
  [/already registered/i, 'Ya hay una cuenta con ese mail. Probá entrar.'],
  [/password should be|weak password/i, 'La contraseña tiene que tener al menos 8 caracteres.'],
  [/email not confirmed/i, 'Todavía no confirmaste tu mail. Revisá tu correo.'],
  [/mfa enroll is disabled/i, 'La verificación en dos pasos no está habilitada. Activala en Supabase (Authentication, Multi-Factor) y probá de nuevo.'],
];

// Los errores de las funciones de la base (código P0001) ya están escritos para el usuario.
export function mensajeDeError(error: { message: string; code?: string } | null): string {
  if (!error) return GENERICO;
  if (error.code === 'P0001') return error.message;
  return traducciones.find(([patron]) => patron.test(error.message))?.[1] ?? GENERICO;
}
