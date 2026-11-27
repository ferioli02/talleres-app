-- La comisión puede ver y exportar el padrón completo: también necesita la verificación en dos pasos (decisión de Lucio, 27/11).
create or replace function es_comision() returns boolean
language sql stable set search_path = public as $$
  select (tiene_rol('comision') and coalesce(auth.jwt() ->> 'aal', '') = 'aal2') or es_admin()
$$;
