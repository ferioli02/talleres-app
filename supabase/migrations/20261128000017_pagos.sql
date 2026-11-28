-- Cobro en efectivo, perdón de deuda e historial (sprint 2).

-- El store entra sin verificación en dos pasos (decisión de Lucio, 27/11).
create function es_store() returns boolean
language sql stable set search_path = public as $$
  select tiene_rol('store')
$$;

grant execute on function es_store() to authenticated;

create table pagos (
  id bigint generated always as identity primary key,
  chico_id uuid not null references chicos,
  medio text not null check (medio in ('efectivo', 'mercadopago')),
  cobro text not null check (cobro in ('familia', 'comision', 'store')),
  cobrado_por uuid references auth.users,
  total numeric(12, 2) not null check (total > 0),
  creado_en timestamptz not null default now()
);

-- un cargo se paga una sola vez: el unique es la última defensa si dos cobros llegan juntos
create table pago_cargos (
  pago_id bigint not null references pagos,
  cargo_id bigint not null unique references cargos,
  monto numeric(12, 2) not null
);

create index pagos_fecha on pagos (creado_en desc);
create index pago_cargos_pago on pago_cargos (pago_id);

alter table pagos enable row level security;
alter table pago_cargos enable row level security;

grant select on pagos, pago_cargos to authenticated;
create policy ver_pagos on pagos for select to authenticated using ((select es_comision()));
create policy ver_pago_cargos on pago_cargos for select to authenticated using ((select es_comision()));

create function cobrar_efectivo(p_chico uuid, p_cargos bigint[]) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_ids bigint[];
  v_n int;
  v_total numeric;
  v_conceptos text[];
  v_pago bigint;
begin
  if not (es_comision() or es_store()) then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  select coalesce(array_agg(distinct x), '{}') into v_ids from unnest(p_cargos) x where x is not null;
  if cardinality(v_ids) = 0 then
    raise exception 'Elegí qué cargos cobrar.';
  end if;
  -- se bloquean en orden de id; si otro cobro ya los tomó, al soltarse dejan de estar pendientes
  select count(*), sum(k.monto), array_agg(k.concepto order by k.id) into v_n, v_total, v_conceptos
  from (
    select id, monto, concepto from cargos
    where id = any (v_ids) and chico_id = p_chico and estado = 'pendiente'
    order by id for update
  ) k;
  if v_n <> cardinality(v_ids) then
    raise exception 'Alguno de esos cargos no se puede cobrar. Actualizá la pantalla y probá de nuevo.';
  end if;
  insert into pagos (chico_id, medio, cobro, cobrado_por, total)
  values (p_chico, 'efectivo', case when es_comision() then 'comision' else 'store' end, auth.uid(), v_total)
  returning id into v_pago;
  insert into pago_cargos (pago_id, cargo_id, monto) select v_pago, id, monto from cargos where id = any (v_ids);
  update cargos set estado = 'pagado' where id = any (v_ids);
  perform registrar_actividad('cobro_efectivo', jsonb_build_object(
    'pago_id', v_pago, 'chico_id', p_chico, 'conceptos', to_jsonb(v_conceptos), 'total', v_total));
  return v_pago;
end
$$;

create function perdonar_deuda(p_cargos bigint[], p_motivo text) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_motivo text := btrim(p_motivo);
  v_ids bigint[];
  v_n int;
  v_total numeric;
  v_chicos jsonb;
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  if nullif(v_motivo, '') is null or char_length(v_motivo) > 200 then
    raise exception 'Escribí el motivo (hasta 200 letras).';
  end if;
  select coalesce(array_agg(distinct x), '{}') into v_ids from unnest(p_cargos) x where x is not null;
  if cardinality(v_ids) = 0 then
    raise exception 'Elegí qué deuda perdonar.';
  end if;
  select count(*), sum(k.monto), jsonb_agg(distinct k.chico_id) into v_n, v_total, v_chicos
  from (select id, monto, chico_id from cargos where id = any (v_ids) and estado = 'pendiente' order by id for update) k;
  if v_n <> cardinality(v_ids) then
    raise exception 'Alguno de esos cargos no se puede perdonar. Actualizá la pantalla y probá de nuevo.';
  end if;
  update cargos set estado = 'perdonado' where id = any (v_ids);
  perform registrar_actividad('deuda_perdonada', jsonb_build_object(
    'cargos', to_jsonb(v_ids), 'chicos', v_chicos, 'total', v_total, 'motivo', v_motivo));
  return v_n;
end
$$;

-- Los filtros son opcionales. Las fechas son del día en Argentina.
create function historial_pagos(
  p_desde date default null, p_hasta date default null, p_medio text default null, p_cobro text default null
) returns table (
  pago_id bigint,
  fecha timestamptz,
  chico text,
  numero_socio int,
  medio text,
  cobro text,
  conceptos text[],
  total numeric
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (es_comision() or es_store()) then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  return query
  select p.id, p.creado_en, c.apellido || ', ' || c.nombre, c.numero_socio, p.medio, p.cobro,
    (select array_agg(g.concepto order by g.id) from pago_cargos pc join cargos g on g.id = pc.cargo_id where pc.pago_id = p.id),
    p.total
  from pagos p
  join chicos c on c.id = p.chico_id
  where (p_desde is null or (p.creado_en at time zone 'America/Argentina/Buenos_Aires')::date >= p_desde)
    and (p_hasta is null or (p.creado_en at time zone 'America/Argentina/Buenos_Aires')::date <= p_hasta)
    and (p_medio is null or p.medio = p_medio)
    and (p_cobro is null or p.cobro = p_cobro)
  order by p.creado_en desc, p.id desc;
end
$$;

grant execute on function cobrar_efectivo(uuid, bigint[]), perdonar_deuda(bigint[], text),
  historial_pagos(date, date, text, text) to authenticated;
