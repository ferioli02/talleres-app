-- Todo lo que compara un vencimiento con "hoy" usa la fecha de Argentina (hoy_ar), no la del servidor (UTC).
-- Son las últimas versiones de generar_cargos_pendientes (016), estado_socios y mis_chicos (018), con current_date cambiado.

-- Los cargos de los meses que todavía no vencieron y que le faltan a este socio (los viejos no se generan).
create or replace function generar_cargos_pendientes(p_chico uuid) returns void
language sql security definer set search_path = public as $$
  -- un solo turno para todo lo que genera cargos: dos a la vez no se pisan ni se pierden cargos
  select pg_advisory_xact_lock(hashtext('cargos'));
  insert into cargos (chico_id, periodo, extra_id, concepto, monto, vence)
  select c.id, m.periodo, null, concepto_cuota(m.periodo), t.monto, m.vence
  from chicos c
  join tipos_cuota t on t.id = c.tipo_cuota_id and t.monto > 0
  cross join meses m
  where c.id = p_chico and c.estado = 'activo' and m.vence >= hoy_ar()
  union all
  select c.id, e.periodo, e.id, e.concepto, e.monto, m.vence
  from chicos c
  join extras e on true
  join meses m on m.periodo = e.periodo
  where c.id = p_chico and c.estado = 'activo' and m.vence >= hoy_ar()
  on conflict do nothing
$$;

revoke execute on function generar_cargos_pendientes(uuid) from public, anon, authenticated, service_role;

-- El DNI sale siempre tapado. Con 7-8 números busca por DNI (sin descifrar), con otros números por socio, si no por nombre.
create or replace function estado_socios(p_texto text default null) returns table (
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
    select bool_or(g.vence < hoy_ar()) as debe, sum(g.monto) as deuda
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
    select bool_or(g.vence < hoy_ar()) as debe, sum(g.monto) as deuda
    from cargos g where g.chico_id = c.id and g.estado = 'pendiente'
  ) d on true
  where v.adulto_id = auth.uid()
  order by f.fecha asc, c.id;
end
$$;
