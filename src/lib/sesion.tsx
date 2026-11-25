import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import type { Rol } from './rutas';
import { supabase } from './supabase';

type Datos = {
  cargando: boolean;
  usuarioId: string | null;
  nombre: string | null;
  roles: Rol[];
  aceptoReglamento: boolean;
  error: string | null;
};

type Sesion = Datos & { salir(): Promise<void>; refrescar(): Promise<void> };

const sinSesion: Datos = { cargando: false, usuarioId: null, nombre: null, roles: [], aceptoReglamento: false, error: null };

const Contexto = createContext<Sesion | null>(null);

async function leerDatos(usuarioId: string | null): Promise<Datos> {
  if (!usuarioId) return sinSesion;
  const [perfil, roles] = await Promise.all([
    supabase.from('perfiles').select('nombre, acepto_reglamento_en').eq('id', usuarioId).maybeSingle(),
    supabase.from('roles').select('rol').eq('usuario_id', usuarioId),
  ]);
  if (perfil.error || roles.error) throw new Error('No se pudieron leer los datos.');
  return {
    cargando: false,
    usuarioId,
    nombre: perfil.data?.nombre ?? null,
    roles: (roles.data ?? []).map((r) => r.rol as Rol),
    aceptoReglamento: perfil.data?.acepto_reglamento_en != null,
    error: null,
  };
}

export function SesionProvider({ children }: { children: ReactNode }) {
  const [datos, setDatos] = useState<Datos>({ ...sinSesion, cargando: true });
  const pedido = useRef(0);

  // Solo vale la última lectura: una más lenta que llega tarde no pisa a la nueva.
  const cargar = useCallback(async (usuarioId: string | null) => {
    const mio = ++pedido.current;
    try {
      const nuevos = await leerDatos(usuarioId);
      if (mio === pedido.current) setDatos(nuevos);
    } catch {
      if (mio === pedido.current) {
        setDatos((antes) => ({ ...antes, cargando: false, error: 'No pudimos cargar tus datos. Probá de nuevo.' }));
      }
    }
  }, []);

  useEffect(() => {
    // Supabase no deja llamar a su cliente dentro de este callback: se difiere un turno.
    const { data } = supabase.auth.onAuthStateChange((_evento, sesion) => {
      setTimeout(() => cargar(sesion?.user.id ?? null), 0);
    });
    return () => data.subscription.unsubscribe();
  }, [cargar]);

  const refrescar = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    await cargar(data.session?.user.id ?? null);
  }, [cargar]);

  const salir = useCallback(async () => {
    await supabase.auth.signOut();
    await cargar(null);
  }, [cargar]);

  const valor = useMemo(() => ({ ...datos, salir, refrescar }), [datos, salir, refrescar]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useSesion(): Sesion {
  const sesion = useContext(Contexto);
  if (!sesion) throw new Error('useSesion se usa dentro de SesionProvider.');
  return sesion;
}
