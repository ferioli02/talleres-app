import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Aviso } from '@/components/Aviso';
import { Boton } from '@/components/Boton';
import { colores } from '@/lib/tema';

// Estado de una lectura: el error con Reintentar (aunque haya datos viejos) o el indicador de carga.
export function Carga({ error, cargando, alReintentar }: { error: string | null; cargando: boolean; alReintentar: () => void }) {
  return (
    <>
      <Aviso texto={error} />
      {error ? (
        <View style={styles.boton}>
          <Boton texto="Reintentar" variante="secundario" onPress={alReintentar} />
        </View>
      ) : cargando ? (
        <ActivityIndicator accessibilityLabel="Cargando" color={colores.verde} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  boton: { alignSelf: 'flex-start' },
});
