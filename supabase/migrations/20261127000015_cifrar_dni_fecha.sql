-- DNI y fecha de nacimiento de los chicos se guardan cifrados: una copia de la base no los muestra (decisión de Lucio, 27/11).
-- Las claves viven en Supabase Vault y se generan acá adentro: no hay ninguna en el repo.
-- Nombre y apellido quedan en claro (se ordenan y se buscan).

create extension if not exists pgcrypto with schema extensions;

-- Solo si no existen: volver a correr la migración no cambia una clave (perdería todo lo cifrado).
do $$
begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'talleres_clave_datos') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'talleres_clave_datos', 'Cifra DNI y fecha de nacimiento de chicos');
  end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'talleres_clave_huella') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'talleres_clave_huella', 'Huella del DNI para buscar sin descifrar');
  end if;
end
$$;

create function cifrar(p text) returns bytea
language sql security definer set search_path = '' as $$
  select extensions.pgp_sym_encrypt(p,
    (select decrypted_secret from vault.decrypted_secrets where name = 'talleres_clave_datos'), 'cipher-algo=aes256')
$$;

create function descifrar(p bytea) returns text
language sql stable security definer set search_path = '' as $$
  select extensions.pgp_sym_decrypt(p,
    (select decrypted_secret from vault.decrypted_secrets where name = 'talleres_clave_datos'))
$$;

-- Siempre da lo mismo para el mismo DNI: sirve para buscar y para que no se repita.
create function huella_dni(p text) returns text
language sql stable security definer set search_path = '' as $$
  select encode(extensions.hmac(p,
    (select decrypted_secret from vault.decrypted_secrets where name = 'talleres_clave_huella'), 'sha256'), 'hex')
$$;

-- Solo las usan las funciones de la base; nadie de afuera, ni la clave del servidor.
revoke execute on function cifrar(text), descifrar(bytea), huella_dni(text) from public, anon, authenticated, service_role;

alter table chicos
  add column dni_cifrado bytea,
  add column dni_huella text,
  add column dni_final text,
  add column fecha_cifrada bytea;

update chicos set
  dni_cifrado = cifrar(dni),
  dni_huella = huella_dni(dni),
  dni_final = right(dni, 3),
  fecha_cifrada = cifrar(to_char(fecha_nacimiento, 'YYYY-MM-DD'));

alter table chicos
  alter column dni_cifrado set not null,
  alter column dni_huella set not null,
  alter column dni_final set not null,
  alter column fecha_cifrada set not null,
  add constraint chicos_dni_huella_key unique (dni_huella),
  add constraint chicos_dni_final_check check (dni_final ~ '^[0-9]{3}$'),
  drop column dni,
  drop column fecha_nacimiento;

-- Lo cifrado no se lee directo: el padrón y el detalle usan dni_final; la fecha, detalle_chico().
revoke select on chicos from authenticated;
grant select (id, nombre, apellido, dni_final, categoria_id, tipo_cuota_id, numero_socio, estado, creado_en) on chicos to authenticated;

create or replace function cargar_chico(
  p_dni text,
  p_nombre text default null,
  p_apellido text default null,
  p_fecha_nacimiento date default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_chico chicos;
  v_vinculo vinculos;
  v_coinciden boolean;
  v_resp boolean;
  v_estado estado_vinculo;
  v_intruso uuid;
  v_filas int;
  v_nombre text := btrim(p_nombre);
  v_apellido text := btrim(p_apellido);
begin
  if not usuario_activo() then
    raise exception 'Tu cuenta está bloqueada. Hablá con la comisión.';
  end if;
  if p_dni is null or p_dni !~ '^[0-9]{7,8}$' then
    raise exception 'El DNI tiene que tener 7 u 8 números, sin puntos.';
  end if;
  if nullif(v_nombre, '') is null or nullif(v_apellido, '') is null or p_fecha_nacimiento is null then
    raise exception 'Completá DNI, nombre, apellido y fecha de nacimiento.';
  end if;
  if char_length(v_nombre) > 80 or char_length(v_apellido) > 80 then
    raise exception 'Revisá el nombre y el apellido.';
  end if;
  if p_fecha_nacimiento > current_date or p_fecha_nacimiento < current_date - interval '100 years' then
    raise exception 'Revisá la fecha de nacimiento.';
  end if;

  -- for update: se ordena con las funciones de la comisión.
  select * into v_chico from chicos where dni_huella = huella_dni(p_dni) for update;

  begin
    if found then
      select * into v_vinculo from vinculos where adulto_id = v_uid and chico_id = v_chico.id;
      if found then
        v_estado := v_vinculo.estado;
        v_coinciden := v_vinculo.datos_coinciden;
      elsif v_chico.estado = 'baja' then
        raise exception 'Ese chico está dado de baja. Hablá con la comisión.';
      else
        perform limitar_vinculos_nuevos();
        -- Solo se compara contra el padrón (chico activo); un chico pendiente lo tipeó otra familia.
        if v_chico.estado = 'activo' then
          -- El nombre no se compara: apodos y segundos nombres.
          v_coinciden := descifrar(v_chico.fecha_cifrada)::date = p_fecha_nacimiento
            and normalizar_texto(v_chico.apellido) = normalizar_texto(v_apellido);
          -- Responsable pendiente con datos que no coincidían: el primero que coincide lo desplaza.
          select adulto_id into v_intruso from vinculos
          where chico_id = v_chico.id and es_responsable and estado = 'pendiente' and datos_coinciden is false;
          v_resp := case
            when v_coinciden then not exists (
              select 1 from vinculos where chico_id = v_chico.id and es_responsable and adulto_id is distinct from v_intruso)
            else not exists (select 1 from vinculos where chico_id = v_chico.id and es_responsable)
          end;
        else
          v_resp := false;
        end if;
        -- Primero se baja al anterior: el índice único admite un solo responsable.
        if v_resp and v_coinciden and v_intruso is not null then
          update vinculos set es_responsable = false
          where chico_id = v_chico.id and adulto_id = v_intruso and estado = 'pendiente' and datos_coinciden is false;
          get diagnostics v_filas = row_count;
          if v_filas = 0 then
            v_resp := false;
          else
            perform registrar_actividad('responsable_reasignado', jsonb_build_object(
              'chico_id', v_chico.id, 'anterior', v_intruso, 'nuevo', v_uid));
          end if;
        end if;
        v_estado := case when v_resp and v_coinciden then 'aprobado' else 'pendiente' end;
        insert into vinculos (adulto_id, chico_id, es_responsable, estado, datos_coinciden)
        values (v_uid, v_chico.id, v_resp, v_estado, v_coinciden);
      end if;
    else
      perform limitar_vinculos_nuevos();
      insert into chicos (dni_cifrado, dni_huella, dni_final, nombre, apellido, fecha_cifrada)
      values (cifrar(p_dni), huella_dni(p_dni), right(p_dni, 3), v_nombre, v_apellido, cifrar(to_char(p_fecha_nacimiento, 'YYYY-MM-DD')))
      returning * into v_chico;
      v_estado := 'pendiente';
      insert into vinculos (adulto_id, chico_id, es_responsable, estado)
      values (v_uid, v_chico.id, true, v_estado);
    end if;
  exception when unique_violation then
    raise exception 'Otra persona está cargando a este chico en este momento. Probá de nuevo en un minuto.';
  end;

  perform registrar_actividad('chico_cargado', jsonb_build_object(
    'chico_id', v_chico.id, 'resultado', v_estado::text, 'datos_coinciden', v_coinciden));
  return jsonb_build_object('chico_id', v_chico.id, 'estado', v_estado::text);
end
$$;

create or replace function mis_chicos() returns table (
  chico_id uuid,
  nombre text,
  apellido text,
  fecha_nacimiento date,
  categoria text,
  numero_socio int,
  estado_chico estado_chico,
  estado_vinculo estado_vinculo,
  es_responsable boolean,
  monto_cuota numeric
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not usuario_activo() then
    raise exception 'Tu cuenta está bloqueada. Hablá con la comisión.';
  end if;
  return query
  select
    c.id,
    case when v.estado = 'pendiente' and v.datos_coinciden is false then null else c.nombre end,
    case when m.completo then c.apellido end,
    case when m.completo then f.fecha end,
    case when m.completo then cat.nombre end,
    case when m.completo then c.numero_socio end,
    case when m.completo then c.estado end,
    v.estado,
    v.es_responsable,
    case when m.completo then t.monto end
  from vinculos v
  join chicos c on c.id = v.chico_id
  cross join lateral (select descifrar(c.fecha_cifrada)::date as fecha) f
  cross join lateral (
    select v.estado = 'aprobado' or (c.estado = 'pendiente' and v.es_responsable) as completo
  ) m
  left join categorias cat on cat.id = c.categoria_id
  left join tipos_cuota t on t.id = c.tipo_cuota_id
  where v.adulto_id = auth.uid()
  order by f.fecha asc, c.id;
end
$$;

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
        v_actualizados := v_actualizados + 1;
      elsif v_socio is null then
        insert into chicos (dni_cifrado, dni_huella, dni_final, nombre, apellido, fecha_cifrada, categoria_id, tipo_cuota_id, estado)
        values (cifrar(v_fila ->> 'dni'), v_fila ->> 'huella', right(v_fila ->> 'dni', 3), v_fila ->> 'nombre', v_fila ->> 'apellido', cifrar(v_fila ->> 'fecha'),
                v_cat, v_tipo, 'activo');
        v_nuevos := v_nuevos + 1;
      else
        insert into chicos (dni_cifrado, dni_huella, dni_final, nombre, apellido, fecha_cifrada, categoria_id, tipo_cuota_id, numero_socio, estado)
        values (cifrar(v_fila ->> 'dni'), v_fila ->> 'huella', right(v_fila ->> 'dni', 3), v_fila ->> 'nombre', v_fila ->> 'apellido', cifrar(v_fila ->> 'fecha'),
                v_cat, v_tipo, v_socio, 'activo');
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

-- El DNI completo solo lo exporta el admin; la comisión lo recibe tapado.
create or replace function exportar_padron() returns table (
  numero_socio int,
  dni text,
  apellido text,
  nombre text,
  fecha_nacimiento date,
  categoria text,
  tipo_cuota text,
  estado estado_chico
)
language plpgsql security definer set search_path = public as $$
declare
  v_completo boolean;
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  v_completo := es_admin();
  perform registrar_actividad('padron_exportado', jsonb_build_object('dni_completo', v_completo));
  return query
  select c.numero_socio,
    case when v_completo then descifrar(c.dni_cifrado) else '**.***.' || c.dni_final end,
    c.apellido, c.nombre, descifrar(c.fecha_cifrada)::date, g.nombre, t.nombre, c.estado
  from chicos c
  left join categorias g on g.id = c.categoria_id
  left join tipos_cuota t on t.id = c.tipo_cuota_id
  order by c.apellido, c.nombre;
end
$$;

create function buscar_chico_por_dni(p_dni text) returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  return (select id from chicos where dni_huella = huella_dni(btrim(p_dni)));
end
$$;

create function detalle_chico(p_chico uuid) returns table (dni text, fecha_nacimiento date)
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  return query
  select '**.***.' || c.dni_final, descifrar(c.fecha_cifrada)::date from chicos c where c.id = p_chico;
end
$$;

grant execute on function buscar_chico_por_dni(text), detalle_chico(uuid) to authenticated;
