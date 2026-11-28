// $ 12.345,00 (es-AR). A mano: no depende de que el dispositivo traiga los datos de idioma.
export function formatearMonto(n: number): string {
  const [entero, decimales] = n.toFixed(2).split('.');
  return `$ ${entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${decimales}`;
}

// 2027-03-10 pasa a 10/03/2027.
export function fechaCorta(iso: string): string {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

// Hora de Argentina (UTC-3 todo el año): 27/11/2026 23:30.
export function formatearFecha(iso: string): string {
  const f = new Date(new Date(iso).getTime() - 3 * 3600 * 1000);
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${dos(f.getUTCDate())}/${dos(f.getUTCMonth() + 1)}/${f.getUTCFullYear()} ${dos(f.getUTCHours())}:${dos(f.getUTCMinutes())}`;
}

// Lee "2026-11-27" o "27/11/2026" y devuelve AAAA-MM-DD; null si no es una fecha real.
export function leerFecha(texto: string): string | null {
  const t = texto.trim();
  const m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/) ?? t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const [a, mes, d] = t.includes('/') ? [m[3], m[2], m[1]] : [m[1], m[2], m[3]];
  const fecha = new Date(Date.UTC(Number(a), Number(mes) - 1, Number(d)));
  if (fecha.getUTCFullYear() !== Number(a) || fecha.getUTCMonth() !== Number(mes) - 1 || fecha.getUTCDate() !== Number(d)) return null;
  return `${a}-${mes.padStart(2, '0')}-${d.padStart(2, '0')}`;
}
