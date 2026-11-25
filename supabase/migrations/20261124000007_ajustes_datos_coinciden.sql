create or replace function normalizar_texto(p text) returns text
language sql immutable set search_path = public as $$
  select regexp_replace(translate(lower(p), 'áéíóúüñàèìòùâêîôûãõç', 'aeiouunaeiouaeiouaoc'), '[''’\s-]', '', 'g')
$$;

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
  if p_fecha_nacimiento > current_date or p_fecha_nacimiento < current_date - interval '25 years' then
    raise exception 'Revisá la fecha de nacimiento.';
  end if;

  -- for update: se ordena con las funciones de la comisión.
  select * into v_chico from chicos where dni = p_dni for update;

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
          v_coinciden := v_chico.fecha_nacimiento = p_fecha_nacimiento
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
      insert into chicos (dni, nombre, apellido, fecha_nacimiento)
      values (p_dni, v_nombre, v_apellido, p_fecha_nacimiento)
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

-- Si los datos no coincidían, no se muestra nada del padrón, ni el nombre.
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
    case when m.completo then c.fecha_nacimiento end,
    case when m.completo then cat.nombre end,
    case when m.completo then c.numero_socio end,
    case when m.completo then c.estado end,
    v.estado,
    v.es_responsable,
    case when m.completo then t.monto end
  from vinculos v
  join chicos c on c.id = v.chico_id
  cross join lateral (
    select v.estado = 'aprobado' or (c.estado = 'pendiente' and v.es_responsable) as completo
  ) m
  left join categorias cat on cat.id = c.categoria_id
  left join tipos_cuota t on t.id = c.tipo_cuota_id
  where v.adulto_id = auth.uid()
  order by c.fecha_nacimiento asc, c.id;
end
$$;

create function rechazar_vinculo(p_adulto uuid, p_chico uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  perform 1 from chicos where id = p_chico for update;
  delete from vinculos where adulto_id = p_adulto and chico_id = p_chico and estado = 'pendiente';
  if not found then
    raise exception 'Ese adulto no está pendiente de aprobación.';
  end if;
  perform registrar_actividad('adulto_rechazado', jsonb_build_object('adulto_id', p_adulto, 'chico_id', p_chico));
end
$$;

grant execute on function rechazar_vinculo(uuid, uuid) to authenticated;
