-- Las acciones de administración exigen entrar con la verificación en dos pasos (aal2).
create function es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select tiene_rol('admin') and coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

create function buscar_usuario(p_email text) returns table (usuario_id uuid, nombre text, roles rol_app[], bloqueado boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_admin() then
    raise exception '%', case when tiene_rol('admin')
      then 'Para hacer esto tenés que entrar con la verificación en dos pasos.'
      else 'No tenés permiso para hacer esto.' end;
  end if;
  return query
  select p.id, p.nombre, array(select r.rol from roles r where r.usuario_id = p.id order by r.rol), p.bloqueado
  from auth.users u
  join perfiles p on p.id = u.id
  where lower(u.email) = lower(p_email);
end
$$;

create function asignar_rol(p_usuario uuid, p_rol rol_app) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then
    raise exception '%', case when tiene_rol('admin')
      then 'Para hacer esto tenés que entrar con la verificación en dos pasos.'
      else 'No tenés permiso para hacer esto.' end;
  end if;
  if p_rol is null then
    raise exception 'Indicá el rol.';
  end if;
  if not exists (select 1 from perfiles where id = p_usuario) then
    raise exception 'Esa persona no tiene cuenta en la app.';
  end if;
  insert into roles (usuario_id, rol) values (p_usuario, p_rol) on conflict do nothing;
  if found then
    perform registrar_actividad('rol_asignado', jsonb_build_object('usuario_id', p_usuario, 'rol', p_rol));
  end if;
end
$$;

create function quitar_rol(p_usuario uuid, p_rol rol_app) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then
    raise exception '%', case when tiene_rol('admin')
      then 'Para hacer esto tenés que entrar con la verificación en dos pasos.'
      else 'No tenés permiso para hacer esto.' end;
  end if;
  if p_rol is null then
    raise exception 'Indicá el rol.';
  end if;
  if p_usuario = auth.uid() and p_rol = 'admin' then
    raise exception 'No podés quitarte el rol de administrador.';
  end if;
  if not exists (select 1 from perfiles where id = p_usuario) then
    raise exception 'Esa persona no tiene cuenta en la app.';
  end if;
  if p_rol = 'admin' then
    perform 1 from roles where rol = 'admin' for update;
    if not es_admin() then
      raise exception '%', case when tiene_rol('admin')
        then 'Para hacer esto tenés que entrar con la verificación en dos pasos.'
        else 'No tenés permiso para hacer esto.' end;
    end if;
    if not exists (
      select 1 from roles r join perfiles p on p.id = r.usuario_id
      where r.rol = 'admin' and not p.bloqueado and r.usuario_id <> p_usuario
    ) then
      raise exception 'Tiene que quedar al menos un administrador.';
    end if;
  end if;
  delete from roles where usuario_id = p_usuario and rol = p_rol;
  if found then
    perform registrar_actividad('rol_quitado', jsonb_build_object('usuario_id', p_usuario, 'rol', p_rol));
  end if;
end
$$;

create function bloquear_usuario(p_usuario uuid, p_bloqueado boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then
    raise exception '%', case when tiene_rol('admin')
      then 'Para hacer esto tenés que entrar con la verificación en dos pasos.'
      else 'No tenés permiso para hacer esto.' end;
  end if;
  if p_bloqueado is null then
    raise exception 'Indicá si hay que bloquear o desbloquear la cuenta.';
  end if;
  if p_bloqueado and p_usuario = auth.uid() then
    raise exception 'No podés bloquear tu propia cuenta.';
  end if;
  perform 1 from perfiles where id = p_usuario for update;
  if not found then
    raise exception 'Esa persona no tiene cuenta en la app.';
  end if;
  if p_bloqueado and exists (select 1 from roles where usuario_id = p_usuario and rol = 'admin') then
    perform 1 from roles where rol = 'admin' for update;
    if not es_admin() then
      raise exception '%', case when tiene_rol('admin')
        then 'Para hacer esto tenés que entrar con la verificación en dos pasos.'
        else 'No tenés permiso para hacer esto.' end;
    end if;
    if not exists (
      select 1 from roles r join perfiles p on p.id = r.usuario_id
      where r.rol = 'admin' and not p.bloqueado and r.usuario_id <> p_usuario
    ) then
      raise exception 'Tiene que quedar al menos un administrador.';
    end if;
  end if;
  update perfiles set bloqueado = p_bloqueado where id = p_usuario and bloqueado <> p_bloqueado;
  if found then
    perform registrar_actividad(
      case when p_bloqueado then 'usuario_bloqueado' else 'usuario_desbloqueado' end,
      jsonb_build_object('usuario_id', p_usuario));
  end if;
end
$$;

grant execute on function
  es_admin(),
  buscar_usuario(text),
  asignar_rol(uuid, rol_app),
  quitar_rol(uuid, rol_app),
  bloquear_usuario(uuid, boolean)
to authenticated;
