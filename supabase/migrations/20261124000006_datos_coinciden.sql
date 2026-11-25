-- null = el chico lo creó este mismo formulario; true/false = se comparó contra el padrón.
alter table vinculos add column datos_coinciden boolean;

create function normalizar_texto(p text) returns text
language sql immutable set search_path = public as $$
  select regexp_replace(translate(lower(btrim(p)), 'áéíóúüñ', 'aeiouun'), '\s+', ' ', 'g')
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

  select * into v_chico from chicos where dni = p_dni;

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
        -- El nombre no se compara: apodos y segundos nombres.
        v_coinciden := v_chico.fecha_nacimiento = p_fecha_nacimiento
          and normalizar_texto(v_chico.apellido) = normalizar_texto(v_apellido);
        -- Un responsable pendiente también cuenta: el índice único no deja que haya dos.
        v_resp := v_chico.estado = 'activo'
          and not exists (select 1 from vinculos where chico_id = v_chico.id and es_responsable);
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

-- Ahora también aprueba al responsable pendiente de un chico activo (datos que no coincidían).
create or replace function aprobar_vinculo(p_adulto uuid, p_chico uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_estado estado_chico;
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  select estado into v_estado from chicos where id = p_chico for update;
  perform 1 from vinculos where adulto_id = p_adulto and chico_id = p_chico and estado = 'pendiente';
  if not found then
    raise exception 'Ese adulto no está pendiente de aprobación.';
  end if;
  if v_estado = 'baja' then
    raise exception 'Ese chico está dado de baja.';
  end if;
  if v_estado = 'pendiente' then
    raise exception 'Primero hay que aprobar al chico.';
  end if;
  update vinculos set estado = 'aprobado' where adulto_id = p_adulto and chico_id = p_chico;
  perform registrar_actividad('adulto_aprobado', jsonb_build_object('adulto_id', p_adulto, 'chico_id', p_chico));
end
$$;

drop function pendientes();
create function pendientes() returns table (
  tipo text,
  chico_id uuid,
  chico text,
  adulto_id uuid,
  adulto text,
  creado_en timestamptz,
  datos_coinciden boolean
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  return query
  select 'chico'::text, c.id, c.nombre || ' ' || c.apellido, p.id, p.nombre, c.creado_en, null::boolean
  from chicos c
  left join vinculos v on v.chico_id = c.id and v.es_responsable
  left join perfiles p on p.id = v.adulto_id
  where c.estado = 'pendiente'
  union all
  select 'adulto'::text, c.id, c.nombre || ' ' || c.apellido, p.id, p.nombre, v.creado_en, v.datos_coinciden
  from vinculos v
  join chicos c on c.id = v.chico_id
  join perfiles p on p.id = v.adulto_id
  where v.estado = 'pendiente' and c.estado = 'activo'
  order by 6, 2;
end
$$;

grant execute on function pendientes() to authenticated;
