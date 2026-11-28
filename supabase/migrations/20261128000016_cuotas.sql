-- Cuotas (sprint 2): meses que se cobran, extras y cargos.
-- La deuda vive en cargos: una fila por socio, mes y concepto, con el monto congelado al crearla.
-- Todo se escribe por funciones; la tabla solo se lee directo con rol de comisión.

create table meses (
  periodo date primary key check (extract(day from periodo) = 1),
  vence date not null,
  creado_en timestamptz not null default now()
);

create table extras (
  id int generated always as identity primary key,
  periodo date not null references meses,
  concepto text not null check (char_length(concepto) between 1 and 60),
  monto numeric(12, 2) not null check (monto > 0)
);

-- el concepto no se repite en el mes, sin importar mayúsculas ni espacios de los costados
create unique index extras_unico on extras (periodo, lower(btrim(concepto)));

create table cargos (
  id bigint generated always as identity primary key,
  chico_id uuid not null references chicos,
  periodo date not null references meses,
  extra_id int references extras,
  concepto text not null,
  monto numeric(12, 2) not null check (monto > 0),
  vence date not null,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'pagado', 'perdonado')),
  creado_en timestamptz not null default now()
);

-- un socio no tiene dos cargos del mismo mes y concepto (extra_id nulo = la cuota)
create unique index cargos_unico on cargos (chico_id, periodo, coalesce(extra_id, 0));
create index cargos_pendientes on cargos (chico_id) where estado = 'pendiente';

alter table meses enable row level security;
alter table extras enable row level security;
alter table cargos enable row level security;

grant select on meses, extras, cargos to authenticated;
create policy ver_meses on meses for select to authenticated using ((select es_comision()));
create policy ver_extras on extras for select to authenticated using ((select es_comision()));
create policy ver_cargos on cargos for select to authenticated using ((select es_comision()));

-- Los nombres van en un array para no depender del idioma de Postgres.
create function concepto_cuota(p_periodo date) returns text
language sql immutable set search_path = public as $$
  select 'Cuota ' || (array['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
    'septiembre', 'octubre', 'noviembre', 'diciembre'])[extract(month from p_periodo)::int]
    || ' ' || extract(year from p_periodo)::int
$$;

-- Los cargos de los meses que todavía no vencieron y que le faltan a este socio (los viejos no se generan).
create function generar_cargos_pendientes(p_chico uuid) returns void
language sql security definer set search_path = public as $$
  -- un solo turno para todo lo que genera cargos: dos a la vez no se pisan ni se pierden cargos
  select pg_advisory_xact_lock(hashtext('cargos'));
  insert into cargos (chico_id, periodo, extra_id, concepto, monto, vence)
  select c.id, m.periodo, null, concepto_cuota(m.periodo), t.monto, m.vence
  from chicos c
  join tipos_cuota t on t.id = c.tipo_cuota_id and t.monto > 0
  cross join meses m
  where c.id = p_chico and c.estado = 'activo' and m.vence >= current_date
  union all
  select c.id, e.periodo, e.id, e.concepto, e.monto, m.vence
  from chicos c
  join extras e on true
  join meses m on m.periodo = e.periodo
  where c.id = p_chico and c.estado = 'activo' and m.vence >= current_date
  on conflict do nothing
$$;

revoke execute on function generar_cargos_pendientes(uuid) from public, anon, authenticated, service_role;

create function habilitar_mes(p_periodo date) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_creados int;
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  perform pg_advisory_xact_lock(hashtext('cargos'));
  if p_periodo is null or extract(day from p_periodo) <> 1 then
    raise exception 'Revisá el mes.';
  end if;
  insert into meses (periodo, vence) values (p_periodo, p_periodo + 9) on conflict do nothing;
  insert into cargos (chico_id, periodo, extra_id, concepto, monto, vence)
  select c.id, p_periodo, null, concepto_cuota(p_periodo), t.monto, p_periodo + 9
  from chicos c
  join tipos_cuota t on t.id = c.tipo_cuota_id and t.monto > 0
  where c.estado = 'activo'
  on conflict do nothing;
  get diagnostics v_creados = row_count;
  perform registrar_actividad('mes_habilitado', jsonb_build_object('periodo', p_periodo, 'cargos_creados', v_creados));
  return v_creados;
end
$$;

create function agregar_extra(p_periodo date, p_concepto text, p_monto numeric) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_concepto text := btrim(p_concepto);
  v_id int;
  v_vence date;
  v_creados int;
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  perform pg_advisory_xact_lock(hashtext('cargos'));
  if nullif(v_concepto, '') is null or char_length(v_concepto) > 60 then
    raise exception 'Revisá el concepto.';
  end if;
  if p_monto is null or p_monto <= 0 or p_monto >= 10000000000 or p_monto <> round(p_monto, 2) then
    raise exception 'Revisá el monto.';
  end if;
  select vence into v_vence from meses where periodo = p_periodo;
  if not found then
    raise exception 'Ese mes todavía no está habilitado.';
  end if;
  begin
    insert into extras (periodo, concepto, monto) values (p_periodo, v_concepto, p_monto) returning id into v_id;
  exception when unique_violation then
    raise exception 'Ese extra ya está cargado en ese mes.';
  end;
  insert into cargos (chico_id, periodo, extra_id, concepto, monto, vence)
  select id, p_periodo, v_id, v_concepto, p_monto, v_vence from chicos where estado = 'activo';
  get diagnostics v_creados = row_count;
  perform registrar_actividad('extra_agregado', jsonb_build_object(
    'periodo', p_periodo, 'extra_id', v_id, 'concepto', v_concepto, 'monto', p_monto, 'cargos_creados', v_creados));
  return v_creados;
end
$$;

grant execute on function habilitar_mes(date), agregar_extra(date, text, numeric) to authenticated;

-- aprobar_chico y asignar_tipo_cuota (última versión: 003) generan los cargos de los meses no vencidos.
create or replace function aprobar_chico(p_chico uuid, p_categoria smallint, p_tipo_cuota int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  perform 1 from chicos where id = p_chico and estado = 'pendiente' for update;
  if not found then
    raise exception 'Ese chico no está pendiente de aprobación.';
  end if;
  if not exists (select 1 from categorias where id = p_categoria) then
    raise exception 'Esa categoría no existe.';
  end if;
  if not exists (select 1 from tipos_cuota where id = p_tipo_cuota and activo) then
    raise exception 'Ese tipo de cuota no existe o no está activo.';
  end if;

  update chicos set estado = 'activo', categoria_id = p_categoria, tipo_cuota_id = p_tipo_cuota where id = p_chico;
  update vinculos set estado = 'aprobado' where chico_id = p_chico and es_responsable and estado = 'pendiente';
  perform generar_cargos_pendientes(p_chico);
  perform registrar_actividad('chico_aprobado', jsonb_build_object(
    'chico_id', p_chico, 'categoria_id', p_categoria, 'tipo_cuota_id', p_tipo_cuota));
end
$$;

create or replace function asignar_tipo_cuota(p_chico uuid, p_tipo int) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_estado estado_chico;
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  if not exists (select 1 from tipos_cuota where id = p_tipo and activo) then
    raise exception 'Ese tipo de cuota no existe o no está activo.';
  end if;
  select estado into v_estado from chicos where id = p_chico for update;
  if not found then
    raise exception 'Ese chico no existe.';
  end if;
  if v_estado = 'baja' then
    raise exception 'Ese chico está dado de baja.';
  end if;
  update chicos set tipo_cuota_id = p_tipo where id = p_chico;
  perform generar_cargos_pendientes(p_chico);
  perform registrar_actividad('tipo_cuota_asignado', jsonb_build_object('chico_id', p_chico, 'tipo_cuota_id', p_tipo));
end
$$;

-- importar_padron (última versión: 015): el socio nuevo, el que pasa a activo y el que cambia de tipo reciben sus cargos.
create or replace function importar_padron(p_filas jsonb, p_confirmar boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_fila jsonb;
  v_pos int;
  v_dni text;
  v_huella text;
  v_nombre text;
  v_apellido text;
  v_fecha_txt text;
  v_fecha date;
  v_cat_txt text;
  v_cat smallint;
  v_tipo_txt text;
  v_tipo int;
  v_socio_txt text;
  v_socio int;
  v_id uuid;
  v_antes estado_chico;
  v_motivo text;
  v_vistos text[] := '{}';
  v_socios int[] := '{}';
  v_errores jsonb := '[]';
  v_validas jsonb := '[]';
  v_nuevos int := 0;
  v_actualizados int := 0;
  v_tope bigint;
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  if p_filas is null or jsonb_typeof(p_filas) <> 'array' then
    raise exception 'El archivo no tiene el formato esperado.';
  end if;
  if jsonb_array_length(p_filas) > 2000 then
    raise exception 'El archivo tiene más de 2000 filas. Dividilo en partes.';
  end if;
  p_confirmar := coalesce(p_confirmar, false);

  for v_fila, v_pos in select e.value, e.ordinality::int from jsonb_array_elements(p_filas) with ordinality e loop
    v_motivo := null;
    v_dni := btrim(v_fila ->> 'dni');
    v_nombre := btrim(v_fila ->> 'nombre');
    v_apellido := btrim(v_fila ->> 'apellido');
    v_fecha_txt := btrim(v_fila ->> 'fecha_nacimiento');
    v_cat_txt := nullif(btrim(v_fila ->> 'categoria'), '');
    v_tipo_txt := nullif(btrim(v_fila ->> 'tipo_cuota'), '');
    v_socio_txt := nullif(btrim(v_fila ->> 'numero_socio'), '');
    v_fecha := null;
    v_cat := null;
    v_tipo := null;
    v_socio := null;
    v_huella := null;

    if v_dni like '%*%' then
      v_motivo := 'El DNI está tapado. Para importar, usá un Excel con los DNI completos.';
    elsif v_dni is null or v_dni !~ '^[0-9]{7,8}$' then
      v_motivo := 'DNI inválido (tiene que tener 7 u 8 números).';
    elsif v_dni = any (v_vistos) then
      v_motivo := 'DNI repetido en el archivo.';
    end if;
    if v_dni ~ '^[0-9]{7,8}$' then
      v_vistos := v_vistos || v_dni;
      v_huella := huella_dni(v_dni);
    end if;

    if v_motivo is null and (
      nullif(v_nombre, '') is null or char_length(v_nombre) > 80
      or nullif(v_apellido, '') is null or char_length(v_apellido) > 80
    ) then
      v_motivo := 'Falta el nombre o el apellido.';
    end if;

    if v_motivo is null then
      begin
        if v_fecha_txt !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
          raise exception 'fecha';
        end if;
        v_fecha := v_fecha_txt::date;
        if v_fecha > current_date or v_fecha < current_date - interval '100 years' then
          raise exception 'fecha';
        end if;
      exception when others then
        v_motivo := 'Fecha de nacimiento inválida (usá AAAA-MM-DD).';
      end;
    end if;

    if v_motivo is null and v_cat_txt is not null then
      select id into v_cat from categorias where lower(btrim(nombre)) = lower(v_cat_txt) order by id limit 1;
      if not found then
        v_motivo := 'La categoría no existe.';
      end if;
    end if;

    if v_motivo is null and v_tipo_txt is not null then
      select id into v_tipo from tipos_cuota where activo and lower(btrim(nombre)) = lower(v_tipo_txt) order by id limit 1;
      if not found then
        v_motivo := 'El tipo de cuota no existe.';
      end if;
    end if;

    if v_motivo is null and v_socio_txt is not null then
      if v_socio_txt !~ '^[0-9]{1,9}$' or v_socio_txt::int = 0 then
        v_motivo := 'Número de socio inválido.';
      else
        v_socio := v_socio_txt::int;
        if v_socio = any (v_socios)
          or exists (select 1 from chicos where numero_socio = v_socio and dni_huella <> v_huella) then
          v_motivo := 'Ese número de socio ya lo tiene otro chico.';
        end if;
      end if;
    end if;

    if v_motivo is not null then
      v_errores := v_errores || jsonb_build_object('fila', v_pos, 'motivo', v_motivo);
    else
      if v_socio is not null then
        v_socios := v_socios || v_socio;
      end if;
      v_validas := v_validas || jsonb_build_object(
        'dni', v_dni, 'huella', v_huella, 'nombre', v_nombre, 'apellido', v_apellido, 'fecha', v_fecha,
        'cat', v_cat, 'tipo', v_tipo, 'socio', v_socio);
    end if;
  end loop;

  if p_confirmar then
    -- la secuencia pasa a los números del archivo antes de insertar, para que los nuevos no choquen
    -- en una secuencia sin usar, last_value es 1 pero todavía no se entregó: no cuenta
    v_tope := greatest(
      coalesce((select max(numero_socio) from chicos), 0),
      coalesce((select max(s) from unnest(v_socios) s), 0),
      (select case when is_called then last_value else 0 end from numero_socio_seq));
    if v_tope > 0 then
      perform setval('numero_socio_seq', v_tope);
    end if;

    for v_fila in select value from jsonb_array_elements(v_validas) loop
      v_cat := (v_fila ->> 'cat')::smallint;
      v_tipo := (v_fila ->> 'tipo')::int;
      v_socio := (v_fila ->> 'socio')::int;
      select id, estado, apellido, descifrar(fecha_cifrada)::date into v_id, v_antes, v_apellido, v_fecha
        from chicos where dni_huella = v_fila ->> 'huella' for update;
      if found then
        update chicos set
          nombre = v_fila ->> 'nombre',
          apellido = v_fila ->> 'apellido',
          fecha_cifrada = cifrar(v_fila ->> 'fecha'),
          categoria_id = coalesce(v_cat, categoria_id),
          tipo_cuota_id = coalesce(v_tipo, tipo_cuota_id),
          numero_socio = coalesce(v_socio, numero_socio),
          estado = case when estado = 'pendiente' then 'activo'::estado_chico else estado end
        where id = v_id;
        if v_antes = 'pendiente' then
          -- solo si lo que cargó el responsable coincide con el padrón; si no, lo decide la comisión
          if v_fecha = (v_fila ->> 'fecha')::date
            and normalizar_texto(v_apellido) = normalizar_texto(v_fila ->> 'apellido') then
            update vinculos set estado = 'aprobado' where chico_id = v_id and es_responsable and estado = 'pendiente';
          else
            update vinculos set datos_coinciden = false where chico_id = v_id and es_responsable and estado = 'pendiente';
          end if;
          perform registrar_actividad('chico_aprobado', jsonb_build_object('chico_id', v_id, 'origen', 'padron'));
        end if;
        perform generar_cargos_pendientes(v_id);
        v_actualizados := v_actualizados + 1;
      elsif v_socio is null then
        insert into chicos (dni_cifrado, dni_huella, dni_final, nombre, apellido, fecha_cifrada, categoria_id, tipo_cuota_id, estado)
        values (cifrar(v_fila ->> 'dni'), v_fila ->> 'huella', right(v_fila ->> 'dni', 3), v_fila ->> 'nombre', v_fila ->> 'apellido', cifrar(v_fila ->> 'fecha'),
                v_cat, v_tipo, 'activo')
        returning id into v_id;
        perform generar_cargos_pendientes(v_id);
        v_nuevos := v_nuevos + 1;
      else
        insert into chicos (dni_cifrado, dni_huella, dni_final, nombre, apellido, fecha_cifrada, categoria_id, tipo_cuota_id, numero_socio, estado)
        values (cifrar(v_fila ->> 'dni'), v_fila ->> 'huella', right(v_fila ->> 'dni', 3), v_fila ->> 'nombre', v_fila ->> 'apellido', cifrar(v_fila ->> 'fecha'),
                v_cat, v_tipo, v_socio, 'activo')
        returning id into v_id;
        perform generar_cargos_pendientes(v_id);
        v_nuevos := v_nuevos + 1;
      end if;
    end loop;

    perform registrar_actividad('padron_importado', jsonb_build_object(
      'nuevos', v_nuevos, 'actualizados', v_actualizados, 'errores', jsonb_array_length(v_errores)));
  else
    select count(*) filter (where exists (select 1 from chicos where dni_huella = f ->> 'huella')),
           count(*) filter (where not exists (select 1 from chicos where dni_huella = f ->> 'huella'))
    into v_actualizados, v_nuevos
    from jsonb_array_elements(v_validas) f;
  end if;

  return jsonb_build_object('nuevos', v_nuevos, 'actualizados', v_actualizados, 'errores', v_errores);
end
$$;

-- dar_de_baja (última versión: 003): toma el mismo turno, así una baja no recibe cargos nuevos a la vez.
create or replace function dar_de_baja(p_chico uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_estado estado_chico;
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  select estado into v_estado from chicos where id = p_chico for update;
  if not found then
    raise exception 'Ese chico no existe.';
  end if;
  perform pg_advisory_xact_lock(hashtext('cargos'));
  if v_estado = 'baja' then
    raise exception 'Ese chico ya está dado de baja.';
  end if;
  update chicos set estado = 'baja' where id = p_chico;
  perform registrar_actividad('chico_baja', jsonb_build_object('chico_id', p_chico));
end
$$;

-- guardar_tipo_cuota (última versión: 003): al pasar de becado a pago, los socios reciben la cuota de los meses vigentes.
create or replace function guardar_tipo_cuota(p_id int, p_nombre text, p_monto numeric, p_activo boolean) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_nombre text := btrim(p_nombre);
  v_anterior numeric;
  v_id int := p_id;
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  if nullif(v_nombre, '') is null or char_length(v_nombre) > 80 then
    raise exception 'Revisá el nombre.';
  end if;
  if p_monto is null or p_monto < 0 then
    raise exception 'El monto no puede ser negativo.';
  end if;
  if p_monto > 9999999999.99 or p_monto <> round(p_monto, 2) then
    raise exception 'Revisá el monto: hasta 2 decimales.';
  end if;
  if p_activo is null then
    raise exception 'Indicá si el tipo de cuota está activo.';
  end if;

  begin
    if p_id is null then
      insert into tipos_cuota (nombre, monto, activo) values (v_nombre, p_monto, p_activo)
      returning id into v_id;
    else
      select monto into v_anterior from tipos_cuota where id = p_id for update;
      if not found then
        raise exception 'Ese tipo de cuota no existe.';
      end if;
      update tipos_cuota set nombre = v_nombre, monto = p_monto, activo = p_activo where id = p_id;
      -- un tipo que pasa de becado a pago: sus socios activos reciben la cuota de los meses que no vencieron
      if v_anterior = 0 and p_monto > 0 then
        perform generar_cargos_pendientes(id) from chicos where tipo_cuota_id = p_id and estado = 'activo';
      end if;
    end if;
  exception when unique_violation then
    raise exception 'Ya hay un tipo de cuota con ese nombre.';
  end;
  perform registrar_actividad('tipo_cuota_guardado', jsonb_build_object(
    'tipo_cuota_id', v_id, 'monto_anterior', v_anterior, 'monto_nuevo', p_monto));
  return v_id;
end
$$;
