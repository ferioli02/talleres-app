import { Linking, Pressable, StyleSheet, Text } from 'react-native';

import { Carga } from '@/components/Carga';
import { Encabezado } from '@/components/Encabezado';
import { Enlace } from '@/components/Enlace';
import { Pantalla } from '@/components/Pantalla';
import { useCarga } from '@/lib/carga';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

type Dato = { clave: string; valor: string };

function Llamar({ numero, texto }: { numero: string; texto: string }) {
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={`Llamar al ${texto}`} onPress={() => Linking.openURL(`tel:${numero}`)} style={styles.llamar}>
      <Text style={styles.numero}>{texto}</Text>
    </Pressable>
  );
}

export default function Emergencias() {
  const { datos, error, recargar } = useCarga<Dato[]>(() => supabase.rpc('datos_club'));
  const dato = (clave: string) => datos?.find((d) => d.clave === clave)?.valor;
  const telefono = dato('telefono_cobertura');
  // los datos del club se escriben a mano: para llamar se dejan solo los números
  const digitos = telefono?.replace(/[^\d+]/g, '');
  return (
    <Pantalla>
      <Encabezado titulo="Emergencias" />
      <Llamar numero="107" texto="107 (emergencias médicas)" />
      <Llamar numero="911" texto="911 (policía y emergencias)" />
      <Carga error={error} cargando={!datos} alReintentar={recargar} />
      {dato('cobertura_medica') ? <Text style={styles.texto}>{`Cobertura médica: ${dato('cobertura_medica')}`}</Text> : null}
      {telefono ? (
        digitos ? (
          <>
            <Text style={styles.texto}>Teléfono de la cobertura:</Text>
            <Llamar numero={digitos} texto={telefono} />
          </>
        ) : (
          <Text style={styles.texto}>{`Teléfono de la cobertura: ${telefono}`}</Text>
        )
      ) : null}
      {dato('contacto_seguro') ? <Text style={styles.texto}>{`Contacto del seguro: ${dato('contacto_seguro')}`}</Text> : null}
      <Enlace texto="Volver al inicio" href="/familia" />
    </Pantalla>
  );
}

const styles = StyleSheet.create({
  llamar: { minHeight: 56, justifyContent: 'center', paddingLeft: 12, borderLeftWidth: 4, borderLeftColor: colores.verde },
  numero: { fontFamily: letra.extra, fontSize: 20, color: colores.verdeNoche, textDecorationLine: 'underline' },
  texto: { fontFamily: letra.normal, fontSize: 16, color: colores.verdeNoche },
});
