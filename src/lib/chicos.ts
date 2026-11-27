export type EstadoChico = 'pendiente' | 'activo' | 'baja';

export const estados: Record<EstadoChico, string> = { pendiente: 'Pendiente', activo: 'Activo', baja: 'Dado de baja' };

// Lo que traen en común el padrón y el detalle (con RLS, la comisión lee todos).
export type Chico = {
  id: string;
  numero_socio: number;
  apellido: string;
  nombre: string;
  estado: EstadoChico;
  categorias: { nombre: string } | null;
  tipos_cuota: { nombre: string; monto: number } | null;
};

// El DNI completo no se muestra: solo los últimos 3 números.
export function dniTapado(final: string): string {
  return `**.***.${final}`;
}
