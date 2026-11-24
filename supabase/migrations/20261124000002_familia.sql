-- Regla 11 de SEGURIDAD: tope de vínculos nuevos por usuario cada 24 horas.
create function limitar_vinculos_nuevos() returns void
language plpgsql set search_path = public as $$
begin
  if (select count(*) from vinculos where adulto_id = auth.uid() and creado_en > now() - interval '24 hours') >= 5 then
    raise exception 'Cargaste muchos chicos hoy. Si necesitás cargar más, hablá con la comisión.';
  end if;
end
$$;

create function cargar_chico(
  p_dni text,
  p_nombre text default null,
  p_apellido text default null,
  p_fecha_nacimiento date default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_chico chicos;
  v_estado estado_vinculo;
  v_resp boolean;
  v_resultado text;
  v_nombre text := btrim(p_nombre);
  v_apellido text := btrim(p_apellido);
begin
  if not usuario_activo() then
    raise exception 'Tu cuenta está bloqueada. Hablá con la comisión.';
  end if;
  if p_dni is null or p_dni !~ '^[0-9]{7,8}$' then
    raise exception 'El DNI tiene que tener 7 u 8 números, sin puntos.';
  end if;

  select * into v_chico from chicos where dni = p_dni;

  begin
  if found then
    select estado into v_estado from vinculos where adulto_id = v_uid and chico_id = v_chico.id;
    if found then
      v_resultado := v_estado::text;
    elsif v_chico.estado = 'baja' then
      raise exception 'Ese chico está dado de baja. Hablá con la comisión.';
    else
      perform limitar_vinculos_nuevos();
      -- Un responsable pendiente también cuenta: el índice único no deja que haya dos.
      v_resp := v_chico.estado = 'activo'
        and not exists (select 1 from vinculos where chico_id = v_chico.id and es_responsable);
      v_estado := case when v_resp then 'aprobado' else 'pendiente' end;
      insert into vinculos (adulto_id, chico_id, es_responsable, estado)
      values (v_uid, v_chico.id, v_resp, v_estado);
      v_resultado := v_estado::text;
    end if;
  else
    if nullif(v_nombre, '') is null or nullif(v_apellido, '') is null or p_fecha_nacimiento is null then
      raise exception 'Ese DNI no está en el padrón. Completá nombre, apellido y fecha de nacimiento.';
    end if;
    if char_length(v_nombre) > 80 or char_length(v_apellido) > 80 then
      raise exception 'Revisá el nombre y el apellido.';
    end if;
    if p_fecha_nacimiento > current_date or p_fecha_nacimiento < current_date - interval '25 years' then
      raise exception 'Revisá la fecha de nacimiento.';
    end if;
    perform limitar_vinculos_nuevos();
    insert into chicos (dni, nombre, apellido, fecha_nacimiento)
    values (p_dni, v_nombre, v_apellido, p_fecha_nacimiento)
    returning * into v_chico;
    v_estado := 'pendiente';
    insert into vinculos (adulto_id, chico_id, es_responsable, estado)
    values (v_uid, v_chico.id, true, v_estado);
    v_resultado := v_estado::text;
  end if;
  exception when unique_violation then
    raise exception 'Otra persona está cargando a este chico en este momento. Probá de nuevo en un minuto.';
  end;

  perform registrar_actividad('chico_cargado', jsonb_build_object('chico_id', v_chico.id, 'resultado', v_resultado));
  return jsonb_build_object('chico_id', v_chico.id, 'estado', v_resultado);
end
$$;

-- Security definer: un segundo adulto pendiente no pasa por RLS (no ve la fila del chico), pero sí tiene que ver el nombre.
-- Solo devuelve vínculos propios y enmascara todo salvo nombre, estado y responsable cuando el chico no es "pendiente y propio".
create function mis_chicos() returns table (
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
    c.nombre,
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

grant execute on function cargar_chico(text, text, text, date), mis_chicos() to authenticated;
