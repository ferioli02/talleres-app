import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { mensajeDeError } from './errores';

type ErrorDb = { message: string; code?: string };

// Lee al entrar a la pantalla. Solo vale la última lectura y los datos anteriores quedan hasta que llegan los nuevos.
export function useCarga<T>(leer: () => PromiseLike<{ data: T | null; error: ErrorDb | null }>) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pedido = useRef(0);

  const recargar = useCallback(async () => {
    const mio = ++pedido.current;
    setError(null);
    let resultado;
    try {
      resultado = await leer();
    } catch {
      resultado = { data: null, error: { message: '' } };
    }
    if (mio !== pedido.current) return;
    if (resultado.error) setError(mensajeDeError(resultado.error));
    else setDatos(resultado.data);
  }, [leer]);

  useFocusEffect(
    useCallback(() => {
      recargar();
    }, [recargar]),
  );

  return { datos, error, recargar };
}

// Una acción a la vez: un segundo toque mientras corre la primera no hace nada.
export function useAccion(alTerminar: () => Promise<void>) {
  const [haciendo, setHaciendo] = useState<string | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const ocupado = useRef(false);

  const ejecutar = useCallback(
    async (clave: string, llamar: () => PromiseLike<{ error: ErrorDb | null }>): Promise<boolean> => {
      if (ocupado.current) return false;
      ocupado.current = true;
      setHaciendo(clave);
      setErrores((e) => ({ ...e, [clave]: '' }));
      try {
        let resultado;
        try {
          resultado = await llamar();
        } catch {
          resultado = { error: { message: '' } };
        }
        if (resultado.error) {
          setErrores((e) => ({ ...e, [clave]: mensajeDeError(resultado.error) }));
          return false;
        }
        await alTerminar();
        return true;
      } finally {
        ocupado.current = false;
        setHaciendo(null);
      }
    },
    [alTerminar],
  );

  const limpiar = useCallback((clave: string) => setErrores((e) => ({ ...e, [clave]: '' })), []);

  return { haciendo, errores, ejecutar, limpiar };
}

const POR_PAGINA = 1000;

// La base devuelve hasta 1000 filas por pedido: se pide de a páginas hasta una más corta.
export async function leerPaginas<T>(pedir: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: ErrorDb | null }>) {
  const filas: T[] = [];
  for (let desde = 0; ; desde += POR_PAGINA) {
    const r = await pedir(desde, desde + POR_PAGINA - 1);
    if (r.error) return { data: null, error: r.error };
    filas.push(...(r.data ?? []));
    if ((r.data ?? []).length < POR_PAGINA) return { data: filas, error: null };
  }
}
