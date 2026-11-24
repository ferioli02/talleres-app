create function importar_padron(p_filas jsonb, p_confirmar boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_fila jsonb;
  v_pos int;
  v_dni text;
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

    if v_dni is null or v_dni !~ '^[0-9]{7,8}$' then
      v_motivo := 'DNI inválido (tiene que tener 7 u 8 números).';
    elsif v_dni = any (v_vistos) then
      v_motivo := 'DNI repetido en el archivo.';
    end if;
    if v_dni ~ '^[0-9]{7,8}$' then
      v_vistos := v_vistos || v_dni;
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
        if v_fecha > current_date or v_fecha < current_date - interval '25 years' then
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
          or exists (select 1 from chicos where numero_socio = v_socio and dni <> v_dni) then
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
        'dni', v_dni, 'nombre', v_nombre, 'apellido', v_apellido, 'fecha', v_fecha,
        'cat', v_cat, 'tipo', v_tipo, 'socio', v_socio);
    end if;
  end loop;

  if p_confirmar then
    -- la secuencia pasa a los números del archivo antes de insertar, para que los nuevos no choquen
    perform setval('numero_socio_seq', greatest(
      (select max(numero_socio) from chicos),
      (select max(s) from unnest(v_socios) s),
      (select last_value from numero_socio_seq)));

    for v_fila in select value from jsonb_array_elements(v_validas) loop
      v_cat := (v_fila ->> 'cat')::smallint;
      v_tipo := (v_fila ->> 'tipo')::int;
      v_socio := (v_fila ->> 'socio')::int;
      select id, estado into v_id, v_antes from chicos where dni = v_fila ->> 'dni' for update;
      if found then
        update chicos set
          nombre = v_fila ->> 'nombre',
          apellido = v_fila ->> 'apellido',
          fecha_nacimiento = (v_fila ->> 'fecha')::date,
          categoria_id = coalesce(v_cat, categoria_id),
          tipo_cuota_id = coalesce(v_tipo, tipo_cuota_id),
          numero_socio = coalesce(v_socio, numero_socio),
          estado = case when estado = 'pendiente' then 'activo'::estado_chico else estado end
        where id = v_id;
        if v_antes = 'pendiente' then
          update vinculos set estado = 'aprobado' where chico_id = v_id and es_responsable and estado = 'pendiente';
          perform registrar_actividad('chico_aprobado', jsonb_build_object('chico_id', v_id, 'origen', 'padron'));
        end if;
        v_actualizados := v_actualizados + 1;
      elsif v_socio is null then
        insert into chicos (dni, nombre, apellido, fecha_nacimiento, categoria_id, tipo_cuota_id, estado)
        values (v_fila ->> 'dni', v_fila ->> 'nombre', v_fila ->> 'apellido', (v_fila ->> 'fecha')::date,
                v_cat, v_tipo, 'activo');
        v_nuevos := v_nuevos + 1;
      else
        insert into chicos (dni, nombre, apellido, fecha_nacimiento, categoria_id, tipo_cuota_id, numero_socio, estado)
        values (v_fila ->> 'dni', v_fila ->> 'nombre', v_fila ->> 'apellido', (v_fila ->> 'fecha')::date,
                v_cat, v_tipo, v_socio, 'activo');
        v_nuevos := v_nuevos + 1;
      end if;
    end loop;

    perform registrar_actividad('padron_importado', jsonb_build_object(
      'nuevos', v_nuevos, 'actualizados', v_actualizados, 'errores', jsonb_array_length(v_errores)));
  else
    select count(*) filter (where exists (select 1 from chicos where dni = f ->> 'dni')),
           count(*) filter (where not exists (select 1 from chicos where dni = f ->> 'dni'))
    into v_actualizados, v_nuevos
    from jsonb_array_elements(v_validas) f;
  end if;

  return jsonb_build_object('nuevos', v_nuevos, 'actualizados', v_actualizados, 'errores', v_errores);
end
$$;

create function exportar_padron() returns table (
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
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  perform registrar_actividad('padron_exportado', '{}');
  return query
  select c.numero_socio, c.dni, c.apellido, c.nombre, c.fecha_nacimiento, g.nombre, t.nombre, c.estado
  from chicos c
  left join categorias g on g.id = c.categoria_id
  left join tipos_cuota t on t.id = c.tipo_cuota_id
  order by c.apellido, c.nombre;
end
$$;

grant execute on function importar_padron(jsonb, boolean), exportar_padron() to authenticated;
