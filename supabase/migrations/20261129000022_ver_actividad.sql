-- Registro de actividad para la comisión (sprint 3): solo lectura.
-- persona: el mail de quien hizo la acción ('Sistema' si no hubo sesión). Si el detalle trae un chico, se suma su nombre.
-- El límite máximo es 1000. Las fechas son del día en Argentina.
create function ver_actividad(
  p_persona uuid default null, p_tipo text default null, p_desde date default null, p_hasta date default null,
  p_limite int default 200
) returns table (id bigint, fecha timestamptz, persona text, tipo text, detalle jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  return query
  select a.id, a.creado_en, coalesce(u.email, 'Sistema')::text, a.tipo,
    case when c.id is null then a.detalle else a.detalle || jsonb_build_object('chico', c.apellido || ', ' || c.nombre) end
  from actividad a
  left join auth.users u on u.id = a.actor_id
  left join chicos c on c.id = case when a.detalle ->> 'chico_id' ~ '^[0-9a-f-]{36}$' then (a.detalle ->> 'chico_id')::uuid end
  where (p_persona is null or a.actor_id = p_persona)
    and (p_tipo is null or a.tipo = p_tipo)
    and (p_desde is null or (a.creado_en at time zone 'America/Argentina/Buenos_Aires')::date >= p_desde)
    and (p_hasta is null or (a.creado_en at time zone 'America/Argentina/Buenos_Aires')::date <= p_hasta)
  order by a.creado_en desc, a.id desc
  limit least(greatest(coalesce(p_limite, 200), 1), 1000);
end
$$;

create function tipos_actividad() returns table (tipo text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  return query select distinct a.tipo from actividad a order by 1;
end
$$;

-- Para el filtro por persona: quienes hicieron algo y tienen (o tuvieron) un rol. Las familias no: serían cientos.
create function personas_actividad() returns table (id uuid, persona text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  return query
  select u.id, coalesce(u.email, 'Sin mail')::text
  from auth.users u
  where u.id in (select a.actor_id from actividad a)
    and (exists (select 1 from roles r where r.usuario_id = u.id)
      or exists (select 1 from actividad a where a.tipo = 'rol_quitado' and a.detalle ->> 'usuario_id' = u.id::text))
  order by 2;
end
$$;

grant execute on function ver_actividad(uuid, text, date, date, int), tipos_actividad(), personas_actividad() to authenticated;
