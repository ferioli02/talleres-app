function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

// Cada palabra tiene que coincidir con el apellido, el nombre o el principio del número de socio.
export function filtrarPadron<T extends { numero_socio: number; apellido: string; nombre: string }>(filas: T[], texto: string): T[] {
  const palabras = normalizar(texto).split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return filas;
  return filas.filter((f) => {
    const letras = normalizar(`${f.apellido} ${f.nombre}`);
    const socio = String(f.numero_socio);
    return palabras.every((p) => letras.includes(p) || socio.startsWith(p));
  });
}
