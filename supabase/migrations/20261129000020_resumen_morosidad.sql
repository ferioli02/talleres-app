-- Resumen de cobranza y morosidad (sprint 3). Las ven la comisión y el store.
-- Esperado: cargos del mes sin perdonados, y sin lo pendiente de socios dados de baja. Cobrado: sin pagos a devolver ni devueltos.
-- "Hoy" y "mes" son los de Argentina. Un cargo perdonado no cuenta como deuda ni como cobrado.

create function hoy_ar() returns date
language sql stable set search_path = public as $$
  select (now() at time zone 'America/Argentina/Buenos_Aires')::date
$$;

-- Sin p_mes es el mes calendario actual. Un mes sin habilitar o sin pagos da ceros.
create function resumen_cobranza(p_mes date default null) returns table (
  esperado numeric,
  cobrado numeric,
  cobrado_efectivo numeric,
  cobrado_mp numeric,
  cobrado_store numeric,
  socios_deben int,
  pendientes_aprobacion int
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_mes date := date_trunc('month', coalesce(p_mes, hoy_ar()))::date;
begin
  if not (es_comision() or es_store()) then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  return query
  select
    -- lo pagado de cualquiera; lo pendiente solo de socios activos (a una baja le quedan cargos futuros que nadie va a pagar)
    (select coalesce(sum(g.monto), 0) from cargos g join chicos c on c.id = g.chico_id
      where g.periodo = v_mes and (g.estado = 'pagado' or (g.estado = 'pendiente' and c.estado = 'activo'))),
    coalesce(sum(p.total), 0),
    coalesce(sum(p.total) filter (where p.medio = 'efectivo'), 0),
    coalesce(sum(p.total) filter (where p.medio = 'mercadopago'), 0),
    coalesce(sum(p.total) filter (where p.cobro = 'store'), 0),
    (select count(distinct g.chico_id)::int from cargos g join chicos c on c.id = g.chico_id
      where g.estado = 'pendiente' and g.vence < hoy_ar() and c.estado = 'activo'),
    case when es_comision() then (select count(*)::int from pendientes()) else 0 end
  from pagos p
  where not p.a_devolver
    -- un pago de Mercado Pago que después se devolvió o tuvo contracargo (ya anotado en la actividad) no cuenta como cobrado
    and not exists (
      select 1 from actividad a where a.tipo = 'pago_mp_devuelto' and a.detalle ->> 'pago_mp_id' = p.pago_mp_id)
    and (p.creado_en at time zone 'America/Argentina/Buenos_Aires')::date >= v_mes
    and (p.creado_en at time zone 'America/Argentina/Buenos_Aires')::date < (v_mes + interval '1 month')::date;
end
$$;

-- Por socio: los meses distintos con algún cargo pendiente vencido (la cuota y un extra del mismo mes son un mes).
-- Los socios dados de baja no cuentan, como en estado_socios.
create function morosos(p_grupo text default null) returns table (
  chico_id uuid,
  numero_socio int,
  apellido text,
  nombre text,
  categoria text,
  meses int,
  total numeric,
  desde date
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (es_comision() or es_store()) then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  if p_grupo is not null and p_grupo not in ('1', '2', '3+') then
    raise exception 'Elegí 1, 2 o 3+ meses.';
  end if;
  return query
  select c.id, c.numero_socio, c.apellido, c.nombre, cat.nombre, d.meses, d.total, d.desde
  from chicos c
  left join categorias cat on cat.id = c.categoria_id
  join lateral (
    select count(distinct g.periodo)::int as meses, sum(g.monto) as total, min(g.periodo) as desde
    from cargos g where g.chico_id = c.id and g.estado = 'pendiente' and g.vence < hoy_ar()
  ) d on d.meses > 0
  where c.estado = 'activo'
    and (p_grupo is null or (case when d.meses >= 3 then '3+' else d.meses::text end) = p_grupo)
  order by d.meses desc, d.total desc, c.apellido, c.nombre, c.id;
end
$$;

-- Siempre las tres filas (1, 2 y 3+), con ceros si no hay nadie.
create function morosidad() returns table (meses_adeudados text, socios int, total numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (es_comision() or es_store()) then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  return query
  select g.grupo, count(m.chico_id)::int, coalesce(sum(m.total), 0)
  from (values ('1'), ('2'), ('3+')) g (grupo)
  left join morosos() m on (case when m.meses >= 3 then '3+' else m.meses::text end) = g.grupo
  group by g.grupo
  order by g.grupo;
end
$$;

grant execute on function resumen_cobranza(date), morosos(text), morosidad() to authenticated;
