import { StyleSheet, Text, View } from 'react-native';

// Pantalla provisoria: el diseño real sale del plan de diseño (tarea P1).
export default function Inicio() {
  return (
    <View style={styles.container}>
      <Text style={styles.titulo}>Talleres</Text>
      <Text>La app del club está en construcción.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 },
  titulo: { fontSize: 28, fontWeight: '700' },
});
