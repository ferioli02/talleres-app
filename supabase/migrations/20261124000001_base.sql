create type rol_app as enum ('admin', 'comision', 'store', 'profe');
create type estado_chico as enum ('pendiente', 'activo', 'baja');
create type estado_vinculo as enum ('pendiente', 'aprobado');

create table perfiles (
  id uuid primary key references auth.users on delete cascade,
  nombre text not null,
  bloqueado boolean not null default false,
  acepto_reglamento_en timestamptz,
  creado_en timestamptz not null default now()
);

create table roles (
  usuario_id uuid references perfiles on delete cascade,
  rol rol_app,
  primary key (usuario_id, rol)
);

create table categorias (
  id smallint generated always as identity primary key,
  nombre text unique not null
);

create table tipos_cuota (
  id int generated always as identity primary key,
  nombre text unique not null,
  monto numeric(12, 2) not null check (monto >= 0),
  activo boolean not null default true
);

create sequence numero_socio_seq;

create table chicos (
  id uuid primary key default gen_random_uuid(),
  dni text unique not null check (dni ~ '^[0-9]{7,8}$'),
  nombre text not null,
  apellido text not null,
  fecha_nacimiento date not null,
  categoria_id smallint references categorias,
  tipo_cuota_id int references tipos_cuota,
  numero_socio int unique not null default nextval('numero_socio_seq'),
  estado estado_chico not null default 'pendiente',
  creado_en timestamptz not null default now()
);

create table vinculos (
  adulto_id uuid references perfiles on delete cascade,
  chico_id uuid references chicos,
  es_responsable boolean not null default false,
  estado estado_vinculo not null default 'pendiente',
  creado_en timestamptz not null default now(),
  primary key (adulto_id, chico_id)
);

create unique index vinculos_un_responsable on vinculos (chico_id) where es_responsable;

create table actividad (
  id bigint generated always as identity primary key,
  actor_id uuid,
  tipo text not null,
  detalle jsonb not null default '{}',
  creado_en timestamptz not null default now()
);


-- Sin recursión en las políticas: estas funciones corren como el dueño de las tablas, que no pasa por RLS.
-- Por eso no usar FORCE ROW LEVEL SECURITY.
create function tiene_rol(r rol_app) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from roles x join perfiles p on p.id = x.usuario_id
    where x.usuario_id = auth.uid() and x.rol = r and not p.bloqueado
  )
$$;

create function usuario_activo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfiles where id = auth.uid() and not bloqueado)
$$;

create function es_comision() returns boolean
language sql stable set search_path = public as $$
  select tiene_rol('comision') or tiene_rol('admin')
$$;

create function registrar_actividad(p_tipo text, p_detalle jsonb) returns void
language sql set search_path = public as $$
  insert into actividad (actor_id, tipo, detalle) values (auth.uid(), p_tipo, p_detalle)
$$;

create function crear_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into perfiles (id, nombre)
  values (
    new.id,
    coalesce(nullif(left(btrim(new.raw_user_meta_data ->> 'nombre'), 80), ''), new.email, 'Sin nombre')
  );
  return new;
end
$$;

create trigger crear_perfil after insert on auth.users
for each row execute function crear_perfil();

create function actividad_inmutable() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception 'El registro de actividad no se puede cambiar ni borrar.';
end
$$;

create trigger actividad_sin_cambios before update or delete on actividad
for each row execute function actividad_inmutable();

create trigger actividad_sin_vaciar before truncate on actividad
for each statement execute function actividad_inmutable();

alter table perfiles enable row level security;
alter table roles enable row level security;
alter table categorias enable row level security;
alter table tipos_cuota enable row level security;
alter table chicos enable row level security;
alter table vinculos enable row level security;
alter table actividad enable row level security;

create policy ver_perfiles on perfiles for select to authenticated
  using ((id = (select auth.uid()) and (select usuario_activo())) or (select es_comision()));

create policy ver_roles on roles for select to authenticated
  using ((usuario_id = (select auth.uid()) and (select usuario_activo())) or (select tiene_rol('admin')));

create policy ver_categorias on categorias for select to authenticated using (true);

create policy ver_tipos_cuota on tipos_cuota for select to authenticated using (true);

create policy ver_chicos on chicos for select to authenticated
  using (
    (select es_comision()) or (
      (select usuario_activo()) and exists (
        select 1 from vinculos v
        where v.chico_id = chicos.id and v.adulto_id = (select auth.uid())
          and (v.estado = 'aprobado' or (chicos.estado = 'pendiente' and v.es_responsable))
      )
    )
  );

create policy ver_vinculos on vinculos for select to authenticated
  using ((adulto_id = (select auth.uid()) and (select usuario_activo())) or (select es_comision()));

create policy ver_actividad on actividad for select to authenticated using ((select es_comision()));

-- En Supabase los privilegios por defecto dan todo a anon y authenticated: se sacan y se da solo lectura.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
-- actividad no se edita ni se borra, tampoco con la clave del servidor.
revoke update, delete, truncate on actividad from service_role;

revoke execute on all functions in schema public from public, anon, authenticated;
-- Las políticas las llaman como el usuario que consulta.
grant execute on function tiene_rol(rol_app), usuario_activo(), es_comision() to authenticated;

-- Lo que creen las próximas migraciones arranca cerrado.
-- EXECUTE a public es global: con "in schema" no se puede sacar.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
