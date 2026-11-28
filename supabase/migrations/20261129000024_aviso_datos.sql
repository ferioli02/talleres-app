-- El aviso de uso de datos es un dato más del club (se edita en la pantalla del reglamento), pero de hasta 20.000 letras.
-- Reemplaza guardar_dato_club (última versión: 021).

alter table club_datos drop constraint club_datos_clave_check, drop constraint club_datos_valor_check;
alter table club_datos
  add constraint club_datos_clave_check check (clave in ('cobertura_medica', 'telefono_cobertura', 'contacto_seguro', 'whatsapp_club', 'aviso_datos')),
  add constraint club_datos_valor_check check (char_length(valor) between 1 and case when clave = 'aviso_datos' then 20000 else 300 end);

create or replace function guardar_dato_club(p_clave text, p_valor text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_valor text := nullif(btrim(p_valor), '');
begin
  if not es_comision() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  if p_clave is null or p_clave not in ('cobertura_medica', 'telefono_cobertura', 'contacto_seguro', 'whatsapp_club', 'aviso_datos') then
    raise exception 'Ese dato no existe.';
  end if;
  if p_clave = 'aviso_datos' and char_length(v_valor) > 20000 then
    raise exception 'Escribí hasta 20.000 letras.';
  end if;
  if p_clave <> 'aviso_datos' and char_length(v_valor) > 300 then
    raise exception 'Escribí hasta 300 letras.';
  end if;
  if v_valor is null then
    delete from club_datos where clave = p_clave;
  else
    insert into club_datos (clave, valor) values (p_clave, v_valor)
    on conflict (clave) do update set valor = excluded.valor;
  end if;
  perform registrar_actividad('dato_club_guardado', jsonb_build_object('clave', p_clave, 'borrado', v_valor is null));
end
$$;
