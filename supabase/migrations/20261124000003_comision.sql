create function aprobar_chico(p_chico uuid, p_categoria smallint, p_tipo_cuota int) returns void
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
  perform registrar_actividad('chico_aprobado', jsonb_build_object(
    'chico_id', p_chico, 'categoria_id', p_categoria, 'tipo_cuota_id', p_tipo_cuota));
end
$$;

create function aprobar_vinculo(p_adulto uuid, p_chico uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_estado estado_chico;
  v_resp boolean;
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  select estado into v_estado from chicos where id = p_chico for update;
  select es_responsable into v_resp from vinculos
  where adulto_id = p_adulto and chico_id = p_chico and estado = 'pendiente';
  if not found then
    raise exception 'Ese adulto no está pendiente de aprobación.';
  end if;
  if v_estado = 'baja' then
    raise exception 'Ese chico está dado de baja.';
  end if;
  if v_estado = 'pendiente' then
    raise exception 'Primero hay que aprobar al chico.';
  end if;
  if v_resp then
    raise exception 'Ese adulto se aprueba junto con el chico.';
  end if;
  update vinculos set estado = 'aprobado' where adulto_id = p_adulto and chico_id = p_chico;
  perform registrar_actividad('adulto_aprobado', jsonb_build_object('adulto_id', p_adulto, 'chico_id', p_chico));
end
$$;

create function cambiar_responsable(p_chico uuid, p_adulto uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_anterior uuid;
  v_estado estado_chico;
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  select estado into v_estado from chicos where id = p_chico for update;
  if v_estado = 'baja' then
    raise exception 'Ese chico está dado de baja.';
  end if;
  perform 1 from vinculos where adulto_id = p_adulto and chico_id = p_chico and estado = 'aprobado' for update;
  if not found then
    raise exception 'Esa persona tiene que estar aprobada como adulto del chico.';
  end if;
  if exists (select 1 from perfiles where id = p_adulto and bloqueado) then
    raise exception 'Esa persona tiene la cuenta bloqueada.';
  end if;

  select adulto_id into v_anterior from vinculos where chico_id = p_chico and es_responsable;
  update vinculos set es_responsable = false where chico_id = p_chico and es_responsable;
  update vinculos set es_responsable = true where chico_id = p_chico and adulto_id = p_adulto;
  perform registrar_actividad('responsable_cambiado', jsonb_build_object(
    'chico_id', p_chico, 'anterior', v_anterior, 'nuevo', p_adulto));
end
$$;

create function dar_de_baja(p_chico uuid) returns void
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
  if v_estado = 'baja' then
    raise exception 'Ese chico ya está dado de baja.';
  end if;
  update chicos set estado = 'baja' where id = p_chico;
  perform registrar_actividad('chico_baja', jsonb_build_object('chico_id', p_chico));
end
$$;

create function guardar_tipo_cuota(p_id int, p_nombre text, p_monto numeric, p_activo boolean) returns int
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
    end if;
  exception when unique_violation then
    raise exception 'Ya hay un tipo de cuota con ese nombre.';
  end;
  perform registrar_actividad('tipo_cuota_guardado', jsonb_build_object(
    'tipo_cuota_id', v_id, 'monto_anterior', v_anterior, 'monto_nuevo', p_monto));
  return v_id;
end
$$;

create function asignar_tipo_cuota(p_chico uuid, p_tipo int) returns void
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
  perform registrar_actividad('tipo_cuota_asignado', jsonb_build_object('chico_id', p_chico, 'tipo_cuota_id', p_tipo));
end
$$;

create function guardar_categoria(p_nombre text) returns smallint
language plpgsql security definer set search_path = public as $$
declare
  v_nombre text := btrim(p_nombre);
  v_id smallint;
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  if nullif(v_nombre, '') is null or char_length(v_nombre) > 80 then
    raise exception 'Revisá el nombre.';
  end if;
  begin
    insert into categorias (nombre) values (v_nombre) returning id into v_id;
  exception when unique_violation then
    raise exception 'Ya hay una categoría con ese nombre.';
  end;
  perform registrar_actividad('categoria_guardada', jsonb_build_object('categoria_id', v_id));
  return v_id;
end
$$;

create function pendientes() returns table (
  tipo text,
  chico_id uuid,
  chico text,
  adulto_id uuid,
  adulto text,
  creado_en timestamptz
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  return query
  select 'chico'::text, c.id, c.nombre || ' ' || c.apellido, p.id, p.nombre, c.creado_en
  from chicos c
  left join vinculos v on v.chico_id = c.id and v.es_responsable
  left join perfiles p on p.id = v.adulto_id
  where c.estado = 'pendiente'
  union all
  select 'adulto'::text, c.id, c.nombre || ' ' || c.apellido, p.id, p.nombre, v.creado_en
  from vinculos v
  join chicos c on c.id = v.chico_id
  join perfiles p on p.id = v.adulto_id
  where v.estado = 'pendiente' and c.estado = 'activo'
  order by 6, 2;
end
$$;

grant execute on function
  aprobar_chico(uuid, smallint, int),
  aprobar_vinculo(uuid, uuid),
  cambiar_responsable(uuid, uuid),
  dar_de_baja(uuid),
  guardar_tipo_cuota(int, text, numeric, boolean),
  asignar_tipo_cuota(uuid, int),
  guardar_categoria(text),
  pendientes()
to authenticated;
