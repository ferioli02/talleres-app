const nombres = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const dos = (n: number) => String(n).padStart(2, '0');

// '2027-03-01' pasa a 'marzo 2027'.
export function nombrePeriodo(periodo: string): string {
  const [a, m] = periodo.split('-');
  return `${nombres[Number(m) - 1]} ${a}`;
}

// Los meses que se ofrecen para habilitar: dos atrás (por si se olvidó uno) y cinco adelante.
export function periodosParaElegir(hoy: Date): string[] {
  return Array.from({ length: 8 }, (_, i) => {
    const f = new Date(hoy.getFullYear(), hoy.getMonth() - 2 + i, 1);
    return `${f.getFullYear()}-${dos(f.getMonth() + 1)}-01`;
  });
}

// Hoy como AAAA-MM-DD, con el día del dispositivo.
export function hoyIso(hoy: Date = new Date()): string {
  return `${hoy.getFullYear()}-${dos(hoy.getMonth() + 1)}-${dos(hoy.getDate())}`;
}

// La cuota vence el día 10: ese día todavía se paga a tiempo.
export function yaVencio(periodo: string, hoy: Date): boolean {
  const vence = `${periodo.slice(0, 8)}10`;
  return hoyIso(hoy) > vence;
}

// Los últimos meses, el actual primero: para elegir de qué mes bajar un reporte.
export function ultimosPeriodos(hoy: Date, cantidad = 12): string[] {
  return Array.from({ length: cantidad }, (_, i) => {
    const f = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1);
    return `${f.getFullYear()}-${dos(f.getMonth() + 1)}-01`;
  });
}

// '2026-02-01' pasa a '2026-02-28'.
export function ultimoDia(periodo: string): string {
  const [a, m] = periodo.split('-').map(Number);
  return `${periodo.slice(0, 8)}${dos(new Date(Date.UTC(a, m, 0)).getUTCDate())}`;
}
