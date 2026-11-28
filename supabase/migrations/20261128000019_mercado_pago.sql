-- Pagar con Mercado Pago (sprint 2).
-- La familia inicia el pago; el cargo queda pagado solo cuando el servidor confirma el aviso de Mercado Pago.
-- "En proceso" = intento en_proceso que todavía no venció (30 minutos). Se calcula al leer, sin tareas programadas.

create table intentos_pago (
  id uuid primary key default gen_random_uuid(),
  chico_id uuid not null references chicos,
  adulto_id uuid not null references perfiles,
  cargos bigint[] not null,
  total numeric(12, 2) not null check (total > 0),
  -- devolver: Mercado Pago cobró pero no se acreditó (cargo ya pagado o perdonado, monto o moneda distinta)
  estado text not null default 'en_proceso' check (estado in ('en_proceso', 'aprobado', 'rechazado', 'devolver')),
  preferencia_id text,
  pago_mp_id text unique,
  creado_en timestamptz not null default now(),
  vence_en timestamptz not null default now() + interval '30 minutes'
);

create index intentos_en_proceso on intentos_pago (chico_id) where estado = 'en_proceso';

alter table intentos_pago enable row level security;
grant select on intentos_pago to authenticated;
create policy ver_intentos on intentos_pago for select to authenticated using ((select es_comision()));

-- Un pago para devolver no se anota en pago_cargos (el cargo ya estaba pagado): sus cargos quedan en cargos_duplicados.
alter table pagos
  add column a_devolver boolean not null default false,
  add column pago_mp_id text unique,
  add column cargos_duplicados bigint[];

-- Devuelve también vence_en: la preferencia de Mercado Pago vence a la misma hora.
create function iniciar_pago(p_chico uuid, p_cargos bigint[]) returns table (intento uuid, total numeric, items jsonb, vence_en timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  v_ids bigint[];
  v_n int;
  v_total numeric;
  v_items jsonb;
  v_id uuid;
  v_vence timestamptz;
begin
  -- solo el adulto responsable, con el vínculo aprobado
  if not (usuario_activo() and exists (
    select 1 from vinculos v
    where v.chico_id = p_chico and v.adulto_id = auth.uid() and v.es_responsable and v.estado = 'aprobado'
  )) then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  select coalesce(array_agg(distinct x), '{}') into v_ids from unnest(p_cargos) x where x is not null;
  if cardinality(v_ids) = 0 then
    raise exception 'Elegí qué cargos pagar.';
  end if;
  -- se bloquean como en cobrar_efectivo: dos inicios o un cobro a la vez no pasan los dos
  select count(*), sum(k.monto), jsonb_agg(jsonb_build_object('id', k.id, 'concepto', k.concepto, 'monto', k.monto) order by k.id)
  into v_n, v_total, v_items
  from (
    select g.id, g.monto, g.concepto from cargos g
    where g.id = any (v_ids) and g.chico_id = p_chico and g.estado = 'pendiente'
    order by g.id for update
  ) k;
  if v_n <> cardinality(v_ids) then
    raise exception 'Alguno de esos cargos no se puede pagar. Actualizá la pantalla y probá de nuevo.';
  end if;
  if exists (
    select 1 from intentos_pago i
    where i.chico_id = p_chico and i.estado = 'en_proceso' and i.vence_en > now() and i.cargos && v_ids
  ) then
    raise exception 'Ese cargo tiene un pago con Mercado Pago en curso. Probá en 30 minutos.';
  end if;
  insert into intentos_pago (chico_id, adulto_id, cargos, total)
  values (p_chico, auth.uid(), (select array_agg(x order by x) from unnest(v_ids) x), v_total)
  returning id, intentos_pago.vence_en into v_id, v_vence;
  perform registrar_actividad('pago_iniciado', jsonb_build_object(
    'intento', v_id, 'chico_id', p_chico, 'cargos', (select to_jsonb(array_agg(x order by x)) from unnest(v_ids) x), 'total', v_total));
  return query select v_id, v_total, v_items, v_vence;
end
$$;

-- Para la pantalla de vuelta: solo el adulto que inició el pago.
create function estado_intento(p_intento uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  v_estado text;
begin
  select estado into v_estado from intentos_pago where id = p_intento and adulto_id = auth.uid() and usuario_activo();
  if not found then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  return v_estado;
end
$$;

-- Sin preferencia (Mercado Pago no la creó), el intento se libera para poder probar de nuevo.
create function guardar_preferencia(p_intento uuid, p_preferencia text) returns void
language sql security definer set search_path = public as $$
  update intentos_pago
  set preferencia_id = p_preferencia, estado = case when p_preferencia is null then 'rechazado' else estado end
  where id = p_intento and estado = 'en_proceso'
$$;

-- La llama el aviso de Mercado Pago (Edge Function aviso-mp) después de verificar la firma y consultar el pago.
-- p_estado es el status del pago en Mercado Pago. El mismo pago (p_pago_mp) dos veces no hace nada,
-- salvo una devolución o contracargo de un pago ya anotado: se anota una vez por estado, sin tocar cargos.
create function confirmar_pago_mp(p_intento uuid, p_pago_mp text, p_monto numeric, p_estado text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_i intentos_pago;
  v_n int;
  v_pago bigint;
  v_total numeric;
begin
  select * into v_i from intentos_pago where id = p_intento for update;
  if not found then
    return;
  end if;
  select id, total into v_pago, v_total from pagos where pago_mp_id = p_pago_mp;
  if found then
    if p_estado in ('refunded', 'charged_back') and not exists (
      select 1 from actividad
      where tipo = 'pago_mp_devuelto' and detalle ->> 'pago_mp_id' = p_pago_mp and detalle ->> 'estado' = p_estado
    ) then
      perform registrar_actividad('pago_mp_devuelto', jsonb_build_object(
        'intento', p_intento, 'pago_mp_id', p_pago_mp, 'estado', p_estado, 'chico_id', v_i.chico_id, 'total', v_total));
    end if;
    return;
  end if;
  -- pendiente (por ejemplo, un pago en efectivo en un local): sigue en proceso hasta que venza o llegue el aviso final
  if p_estado in ('pending', 'in_process', 'authorized') then
    return;
  end if;
  if p_estado <> 'approved' then
    update intentos_pago set estado = 'rechazado' where id = p_intento and estado = 'en_proceso';
    return;
  end if;

  if p_monto is distinct from v_i.total then
    -- la plata entró pero no corresponde: se devuelve (en otra moneda no se sabe el monto en pesos: va el total del intento)
    insert into pagos (chico_id, medio, cobro, total, pago_mp_id, a_devolver, cargos_duplicados)
    values (v_i.chico_id, 'mercadopago', 'familia', coalesce(p_monto, v_i.total), p_pago_mp, true, v_i.cargos);
    update intentos_pago set estado = 'devolver', pago_mp_id = coalesce(pago_mp_id, p_pago_mp) where id = p_intento;
    perform registrar_actividad('pago_monto_distinto', jsonb_build_object(
      'intento', p_intento, 'pago_mp_id', p_pago_mp, 'monto', p_monto, 'total', v_i.total));
    return;
  end if;

  select count(*) into v_n from (
    select id from cargos where id = any (v_i.cargos) and estado = 'pendiente' order by id for update
  ) k;
  if v_n = cardinality(v_i.cargos) then
    insert into pagos (chico_id, medio, cobro, total, pago_mp_id)
    values (v_i.chico_id, 'mercadopago', 'familia', v_i.total, p_pago_mp)
    returning id into v_pago;
    insert into pago_cargos (pago_id, cargo_id, monto) select v_pago, id, monto from cargos where id = any (v_i.cargos);
    update cargos set estado = 'pagado' where id = any (v_i.cargos);
    update intentos_pago set estado = 'aprobado', pago_mp_id = coalesce(pago_mp_id, p_pago_mp) where id = p_intento;
    perform registrar_actividad('pago_mp_acreditado', jsonb_build_object(
      'pago_id', v_pago, 'intento', p_intento, 'chico_id', v_i.chico_id, 'total', v_i.total));
  else
    -- algún cargo ya estaba pagado (o perdonado): la plata se devuelve y los cargos no se tocan
    insert into pagos (chico_id, medio, cobro, total, pago_mp_id, a_devolver, cargos_duplicados)
    values (v_i.chico_id, 'mercadopago', 'familia', v_i.total, p_pago_mp, true, v_i.cargos);
    update intentos_pago set estado = 'devolver', pago_mp_id = coalesce(pago_mp_id, p_pago_mp) where id = p_intento;
    perform registrar_actividad('pago_para_devolver', jsonb_build_object(
      'intento', p_intento, 'pago_mp_id', p_pago_mp, 'chico_id', v_i.chico_id, 'total', v_i.total));
  end if;
end
$$;

revoke execute on function guardar_preferencia(uuid, text), confirmar_pago_mp(uuid, text, numeric, text) from public, anon, authenticated;
grant execute on function guardar_preferencia(uuid, text), confirmar_pago_mp(uuid, text, numeric, text) to service_role;

-- cobrar_efectivo (última versión: 017): no cobra un cargo con un pago de Mercado Pago en curso.
create or replace function cobrar_efectivo(p_chico uuid, p_cargos bigint[]) returns bigint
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
  if exists (
    select 1 from intentos_pago i
    where i.chico_id = p_chico and i.estado = 'en_proceso' and i.vence_en > now() and i.cargos && v_ids
  ) then
    raise exception 'Ese cargo tiene un pago con Mercado Pago en curso. Probá en 30 minutos.';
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

-- estado_cuenta (última versión: 018) suma en_proceso: cambia lo que devuelve, hay que recrearla.
drop function estado_cuenta(uuid);

create function estado_cuenta(p_chico uuid) returns table (
  cargo_id bigint,
  concepto text,
  monto numeric,
  vence date,
  estado text,
  es_extra boolean,
  en_proceso boolean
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
  select g.id, g.concepto, g.monto, g.vence, g.estado, g.extra_id is not null,
    exists (
      select 1 from intentos_pago i
      where i.chico_id = g.chico_id and i.estado = 'en_proceso' and i.vence_en > now() and g.id = any (i.cargos))
  from cargos g
  where g.chico_id = p_chico and g.estado = 'pendiente'
  order by g.vence, g.extra_id nulls first, g.id;
end
$$;

-- historial_pagos (última versión: 017) suma a_devolver y un filtro por eso: hay que recrearla.
drop function historial_pagos(date, date, text, text);

create function historial_pagos(
  p_desde date default null, p_hasta date default null, p_medio text default null, p_cobro text default null,
  p_a_devolver boolean default null
) returns table (
  pago_id bigint,
  fecha timestamptz,
  chico text,
  numero_socio int,
  medio text,
  cobro text,
  conceptos text[],
  total numeric,
  a_devolver boolean
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (es_comision() or es_store()) then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  return query
  select p.id, p.creado_en, c.apellido || ', ' || c.nombre, c.numero_socio, p.medio, p.cobro,
    coalesce(
      (select array_agg(g.concepto order by g.id) from pago_cargos pc join cargos g on g.id = pc.cargo_id where pc.pago_id = p.id),
      (select array_agg(g.concepto order by g.id) from cargos g where g.id = any (p.cargos_duplicados))),
    p.total, p.a_devolver
  from pagos p
  join chicos c on c.id = p.chico_id
  where (p_desde is null or (p.creado_en at time zone 'America/Argentina/Buenos_Aires')::date >= p_desde)
    and (p_hasta is null or (p.creado_en at time zone 'America/Argentina/Buenos_Aires')::date <= p_hasta)
    and (p_medio is null or p.medio = p_medio)
    and (p_cobro is null or p.cobro = p_cobro)
    and (p_a_devolver is null or p.a_devolver = p_a_devolver)
  order by p.creado_en desc, p.id desc;
end
$$;

grant execute on function iniciar_pago(uuid, bigint[]), estado_intento(uuid), estado_cuenta(uuid),
  historial_pagos(date, date, text, text, boolean) to authenticated;
