import { Slot } from 'expo-router';

import { Acceso } from '@/components/Acceso';
import { Panel, type EnlacePanel } from '@/components/Panel';

const enlaces: EnlacePanel[] = [
  { texto: 'Cuotas', href: '/store', activo: (r) => r === '/store' || r.startsWith('/store/socio') },
  { texto: 'Pagos', href: '/store/pagos', activo: (r) => r.startsWith('/store/pagos') },
];

// El store entra sin verificación en dos pasos (decisión de Lucio, 27/11).
export default function Layout() {
  return (
    <Acceso roles={['store']}>
      <Panel seccion="Store" enlaces={enlaces}>
        <Slot />
      </Panel>
    </Acceso>
  );
}
