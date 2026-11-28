import { Encabezado } from '@/components/Encabezado';
import { Enlace } from '@/components/Enlace';
import { Pantalla } from '@/components/Pantalla';
import { TextoReglamento } from '@/components/TextoReglamento';

// Para quien ya aceptó: la pantalla de (entrar) lo manda al inicio.
export default function Reglamento() {
  return (
    <Pantalla>
      <Encabezado titulo="Reglamento" />
      <TextoReglamento />
      <Enlace texto="Volver al inicio" href="/familia" />
    </Pantalla>
  );
}
