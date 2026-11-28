import { StyleSheet, Text } from 'react-native';

import { Carga } from '@/components/Carga';
import { useCarga } from '@/lib/carga';
import { formatearFecha } from '@/lib/formato';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

type Vigente = { version: number; texto: string; creado_en: string };

// El reglamento vigente. También lo lee quien todavía no tiene cuenta.
export function TextoReglamento() {
  const { datos, error, recargar } = useCarga<Vigente[]>(() => supabase.rpc('reglamento_vigente'));
  const vigente = datos?.[0];
  return (
    <>
      <Carga error={error} cargando={!datos} alReintentar={recargar} />
      {!datos ? null : !vigente ? (
        <Text style={styles.texto}>El club todavía no cargó el reglamento.</Text>
      ) : (
        <>
          <Text style={styles.version}>{`Versión ${vigente.version}, del ${formatearFecha(vigente.creado_en).slice(0, 10)}`}</Text>
          <Text style={styles.texto}>{vigente.texto}</Text>
        </>
      )}
    </>
  );
}

type Dato = { clave: string; valor: string };

// El aviso de uso de datos que cargó la comisión.
export function TextoAvisoDatos() {
  const { datos, error, recargar } = useCarga<Dato[]>(() => supabase.rpc('datos_club'));
  const aviso = datos?.find((d) => d.clave === 'aviso_datos')?.valor;
  return (
    <>
      <Carga error={error} cargando={!datos} alReintentar={recargar} />
      {!datos ? null : <Text style={styles.texto}>{aviso ?? 'El club todavía no cargó el aviso de uso de datos.'}</Text>}
    </>
  );
}

const styles = StyleSheet.create({
  version: { fontFamily: letra.negrita, fontSize: 15, color: colores.verdeNoche },
  texto: { fontFamily: letra.normal, fontSize: 16, color: colores.verdeNoche },
});
