// Acepta "15000", "15.000", "15000,50" y "15.000,50". Devuelve null si no se entiende.
export function leerMonto(texto: string): number | null {
  const partes = texto.replace(/[\s$]/g, '').match(/^(?:(\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?|(\d+)(?:[,.](\d{1,2}))?)$/);
  if (!partes) return null;
  const entero = (partes[1] ?? partes[3]).replace(/\./g, '');
  return Number(`${entero}.${partes[2] ?? partes[4] ?? '0'}`);
}
