export function limpiarDni(s: string): string {
  return s.replace(/[.\s]/g, '');
}

// AAAA-MM-DD si es una fecha real del calendario; si no, null.
export function armarFecha(dia: string, mes: string, anio: string): string | null {
  if (!/^\d{1,2}$/.test(dia) || !/^\d{1,2}$/.test(mes) || !/^\d{4}$/.test(anio)) return null;
  const d = Number(dia);
  const m = Number(mes);
  const a = Number(anio);
  const fecha = new Date(Date.UTC(a, m - 1, d));
  if (fecha.getUTCFullYear() !== a || fecha.getUTCMonth() !== m - 1 || fecha.getUTCDate() !== d) return null;
  return `${anio}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
