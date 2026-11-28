-- Reglamento editable y datos del club (sprint 3).
-- El reglamento es un registro como actividad: solo se agregan versiones, nunca se cambian ni se borran.

create table reglamentos (
  version int generated always as identity primary key,
  texto text not null check (char_length(texto) between 1 and 20000),
  creado_por uuid references perfiles,
  creado_en timestamptz not null default now()
);

create function reglamentos_inmutable() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception 'El reglamento no se puede cambiar ni borrar. Publicá una versión nueva.';
end
$$;

create trigger reglamentos_sin_cambios before update or delete on reglamentos
for each row execute function reglamentos_inmutable();

create trigger reglamentos_sin_vaciar before truncate on reglamentos
for each statement execute function reglamentos_inmutable();

-- Sin permiso directo: se lee y se escribe por funciones.
alter table reglamentos enable row level security;
revoke all on reglamentos from anon, authenticated;
revoke update, delete, truncate on reglamentos from service_role;

alter table perfiles add column vio_reglamento_version int;

create function publicar_reglamento(p_texto text) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_texto text := btrim(p_texto);
  v_version int;
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  if coalesce(char_length(v_texto), 0) not between 1 and 20000 then
    raise exception 'Escribí el reglamento (hasta 20.000 letras).';
  end if;
  insert into reglamentos (texto, creado_por) values (v_texto, auth.uid()) returning version into v_version;
  perform registrar_actividad('reglamento_publicado', jsonb_build_object('version', v_version));
  return v_version;
end
$$;

-- La última versión. cambio_desde_que_acepte: aceptó antes de que se publicara y todavía no la vio.
-- Sin versiones, no devuelve filas. También la lee quien todavía no tiene cuenta (pantalla previa al registro).
create function reglamento_vigente() returns table (version int, texto text, creado_en timestamptz, cambio_desde_que_acepte boolean)
language sql stable security definer set search_path = public as $$
  select r.version, r.texto, r.creado_en,
    coalesce((
      select p.acepto_reglamento_en < r.creado_en and coalesce(p.vio_reglamento_version, 0) < r.version
      from perfiles p where p.id = auth.uid()
    ), false)
  from reglamentos r
  order by r.version desc
  limit 1
$$;

create function marcar_reglamento_visto() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not usuario_activo() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  update perfiles set vio_reglamento_version = (select max(version) from reglamentos) where id = auth.uid();
end
$$;

create function versiones_reglamento() returns table (version int, creado_en timestamptz, quien text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  return query
  select r.version, r.creado_en, coalesce(p.nombre, 'Sistema')
  from reglamentos r left join perfiles p on p.id = r.creado_por
  order by r.version desc;
end
$$;

create table club_datos (
  clave text primary key check (clave in ('cobertura_medica', 'telefono_cobertura', 'contacto_seguro', 'whatsapp_club')),
  valor text not null check (char_length(valor) between 1 and 300)
);

alter table club_datos enable row level security;
revoke all on club_datos from anon, authenticated;

-- Un valor vacío borra el dato.
create function guardar_dato_club(p_clave text, p_valor text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_valor text := nullif(btrim(p_valor), '');
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  if p_clave is null or p_clave not in ('cobertura_medica', 'telefono_cobertura', 'contacto_seguro', 'whatsapp_club') then
    raise exception 'Ese dato no existe.';
  end if;
  if char_length(v_valor) > 300 then
    raise exception 'Escribí hasta 300 letras.';
  end if;
  if v_valor is null then
    delete from club_datos where clave = p_clave;
  else
    insert into club_datos (clave, valor) values (p_clave, v_valor)
    on conflict (clave) do update set valor = excluded.valor;
  end if;
  perform registrar_actividad('dato_club_guardado', jsonb_build_object('clave', p_clave, 'borrado', v_valor is null));
end
$$;

-- Sin sesión solo se ven el WhatsApp (va en una página pública) y el aviso de uso de datos (se lee antes de registrarse).
create function datos_club() returns table (clave text, valor text)
language sql stable security definer set search_path = public as $$
  select clave, valor from club_datos
  where auth.uid() is not null or clave in ('whatsapp_club', 'aviso_datos')
  order by clave
$$;

grant execute on function publicar_reglamento(text), marcar_reglamento_visto(), versiones_reglamento(),
  guardar_dato_club(text, text) to authenticated;
grant execute on function reglamento_vigente(), datos_club() to anon, authenticated;
