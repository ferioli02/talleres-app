-- Un admin que actúa como comisión también necesita la verificación en dos pasos (es_admin exige aal2).
create or replace function es_comision() returns boolean
language sql stable set search_path = public as $$
  select tiene_rol('comision') or es_admin()
$$;
