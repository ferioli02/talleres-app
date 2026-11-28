import { Encabezado } from '@/components/Encabezado';
import { Pantalla } from '@/components/Pantalla';
import { TextoAvisoDatos, TextoReglamento } from '@/components/TextoReglamento';

export default function Reglamento() {
  return (
    <Pantalla>
      <Encabezado titulo="Reglamento y datos" />
      <TextoReglamento />
      <TextoAvisoDatos />
    </Pantalla>
  );
}
