-- Estado de cuenta (sprint 2): qué debe un socio, quién debe, y "debe"/"deuda" en mis_chicos().

create function estado_cuenta(p_chico uuid) returns table (
  cargo_id bigint,
  concepto text,
  monto numeric,
  vence date,
  estado text,
  es_extra boolean
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (es_comision() or es_store() or (
    usuario_activo() and exists (
      select 1 from vinculos v where v.chico_id = p_chico and v.adulto_id = auth.uid() and v.estado = 'aprobado')
  )) then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  return query
  select g.id, g.concepto, g.monto, g.vence, g.estado, g.extra_id is not null
  from cargos g
  where g.chico_id = p_chico and g.estado = 'pendiente'
  order by g.vence, g.extra_id nulls first, g.id;
end
$$;

-- El DNI sale siempre tapado. Con 7-8 números busca por DNI (sin descifrar), con otros números por socio, si no por nombre.
create function estado_socios(p_texto text default null) returns table (
  chico_id uuid,
  numero_socio int,
  apellido text,
  nombre text,
  dni text,
  categoria text,
  debe boolean,
  deuda numeric
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_texto text := nullif(btrim(p_texto), '');
  v_patron text := '%' || replace(replace(replace(coalesce(nullif(btrim(p_texto), ''), ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  if not (es_comision() or es_store()) then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  return query
  select c.id, c.numero_socio, c.apellido, c.nombre, '**.***.' || c.dni_final, cat.nombre,
    coalesce(d.debe, false), coalesce(d.deuda, 0)
  from chicos c
  left join categorias cat on cat.id = c.categoria_id
  left join lateral (
    select bool_or(g.vence < current_date) as debe, sum(g.monto) as deuda
    from cargos g where g.chico_id = c.id and g.estado = 'pendiente'
  ) d on true
  where c.estado = 'activo' and (
    v_texto is null
    or case
      when v_texto ~ '^[0-9]{7,8}$' then c.dni_huella = huella_dni(v_texto)
      when v_texto ~ '^[0-9]+$' then c.numero_socio::numeric = v_texto::numeric
      else c.nombre || ' ' || c.apellido ilike v_patron or c.apellido || ' ' || c.nombre ilike v_patron
    end)
  order by c.apellido, c.nombre, c.id;
end
$$;

-- mis_chicos suma debe y deuda (solo con el vínculo completo): cambia el tipo de lo que devuelve, hay que recrearla.
drop function mis_chicos();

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
  monto_cuota numeric,
  debe boolean,
  deuda numeric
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
    case when m.completo then t.monto end,
    case when m.completo then coalesce(d.debe, false) end,
    case when m.completo then coalesce(d.deuda, 0) end
  from vinculos v
  join chicos c on c.id = v.chico_id
  cross join lateral (select descifrar(c.fecha_cifrada)::date as fecha) f
  cross join lateral (
    select v.estado = 'aprobado' or (c.estado = 'pendiente' and v.es_responsable) as completo
  ) m
  left join categorias cat on cat.id = c.categoria_id
  left join tipos_cuota t on t.id = c.tipo_cuota_id
  left join lateral (
    select bool_or(g.vence < current_date) as debe, sum(g.monto) as deuda
    from cargos g where g.chico_id = c.id and g.estado = 'pendiente'
  ) d on true
  where v.adulto_id = auth.uid()
  order by f.fecha asc, c.id;
end
$$;

grant execute on function estado_cuenta(uuid), estado_socios(text), mis_chicos() to authenticated;
