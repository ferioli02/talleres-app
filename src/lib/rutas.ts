export type Rol = 'admin' | 'comision' | 'store' | 'profe';

export function inicioSegunRoles(roles: Rol[]): '/(admin)' | '/(comision)' | '/(familia)' {
  if (roles.includes('admin')) return '/(admin)';
  if (roles.includes('comision')) return '/(comision)';
  return '/(familia)';
}
