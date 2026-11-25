create function aceptar_reglamento() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not usuario_activo() then
    raise exception 'No tenés permiso para hacer esto.';
  end if;
  update perfiles set acepto_reglamento_en = now() where id = auth.uid() and acepto_reglamento_en is null;
  if found then
    perform registrar_actividad('reglamento_aceptado', '{}');
  end if;
end
$$;

grant execute on function aceptar_reglamento() to authenticated;
