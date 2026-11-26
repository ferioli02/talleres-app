import { createElement, useRef } from 'react';

import { Boton } from '@/components/Boton';

// Solo web: un botón que abre el selector de archivos del navegador.
export function ElegirArchivo({ texto, alElegir, deshabilitado }: { texto: string; alElegir: (archivo: File) => void; deshabilitado?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Boton texto={texto} deshabilitado={deshabilitado} onPress={() => input.current?.click()} />
      {createElement('input', {
        ref: input,
        type: 'file',
        accept: '.xlsx',
        'aria-hidden': true,
        tabIndex: -1,
        style: { display: 'none' },
        onChange: (e: { target: HTMLInputElement }) => {
          const archivo = e.target.files?.[0];
          e.target.value = '';
          if (archivo) alElegir(archivo);
        },
      })}
    </>
  );
}
