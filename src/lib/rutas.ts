export type Rol = 'admin' | 'comision' | 'store' | 'profe';

export function inicioSegunRoles(roles: Rol[]): '/admin' | '/comision' | '/store' | '/familia' {
  if (roles.includes('admin')) return '/admin';
  if (roles.includes('comision')) return '/comision';
  if (roles.includes('store')) return '/store';
  return '/familia';
}
