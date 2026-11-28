import { Slot } from 'expo-router';

import { Acceso } from '@/components/Acceso';
import { DosPasos } from '@/components/DosPasos';
import { Panel, type EnlacePanel } from '@/components/Panel';
import { useSesion } from '@/lib/sesion';

const enlaces: EnlacePanel[] = [
  { texto: 'Pendientes', href: '/comision', activo: (r) => r === '/comision' },
  { texto: 'Padrón', href: '/comision/padron', activo: (r) => r.startsWith('/comision/padron') || r.startsWith('/comision/chico') || r.startsWith('/comision/importar') },
  { texto: 'Cuotas', href: '/comision/cuotas', activo: (r) => r.startsWith('/comision/cuotas') },
  { texto: 'Pagos', href: '/comision/pagos', activo: (r) => r.startsWith('/comision/pagos') },
  { texto: 'Reportes', href: '/comision/reportes', activo: (r) => r.startsWith('/comision/reportes') },
  { texto: 'Reglamento', href: '/comision/reglamento', activo: (r) => r.startsWith('/comision/reglamento') },
  { texto: 'Actividad', href: '/comision/actividad', activo: (r) => r.startsWith('/comision/actividad') },
];

export default function Layout() {
  const { usuarioId } = useSesion();
  // Comisión y admin pasan por la verificación en dos pasos (la base la exige). Con otra cuenta se revisa de cero.
  return (
    <Acceso roles={['comision', 'admin']}>
      <DosPasos key={usuarioId ?? ''}>
        <Panel seccion="Comisión" enlaces={enlaces}>
          <Slot />
        </Panel>
      </DosPasos>
    </Acceso>
  );
}
