import { StyleSheet, Text, View } from 'react-native';

import { Tarjeta } from '@/components/Tarjeta';
import { colores, letra } from '@/lib/tema';

// Sin `debe` (todavía no se sabe) no se muestra la tarjeta.
type Props = { nombre: string; apellido: string; categoria: string | null; numeroSocio: number; debe?: boolean };

export function Carnet({ nombre, apellido, categoria, numeroSocio, debe }: Props) {
  return (
    <View accessible accessibilityLabel={`Carnet de socio de ${nombre} ${apellido}, número ${numeroSocio}${debe == null ? '' : debe ? ', debe' : ', al día'}`} style={styles.carnet}>
      <View style={styles.datos}>
        <Text style={styles.nombre} numberOfLines={1}>{`${nombre} ${apellido}`}</Text>
        {categoria ? <Text style={styles.categoria}>{`Categoría ${categoria}`}</Text> : null}
      </View>
      <View style={styles.franja}>
        <Text style={styles.socio}>Socio</Text>
        <Text style={styles.numero}>{numeroSocio}</Text>
      </View>
      {debe == null ? null : <Tarjeta debe={debe} />}
    </View>
  );
}

const styles = StyleSheet.create({
  carnet: {
    width: '100%',
    aspectRatio: 342 / 214,
    backgroundColor: colores.verde,
    borderRadius: 12,
    overflow: 'hidden',
  },
  datos: { padding: 20, gap: 4 },
  nombre: { fontFamily: letra.extra, fontSize: 24, color: colores.blanco },
  categoria: { fontFamily: letra.normal, fontSize: 15, color: colores.blanco },
  franja: {
    position: 'absolute',
    left: '-20%',
    width: '140%',
    top: '40%',
    height: 58,
    backgroundColor: colores.blanco,
    transform: [{ rotate: '-12deg' }],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    paddingRight: '22%',
  },
  socio: { fontFamily: letra.negrita, fontSize: 14, color: colores.verdeNoche },
  numero: { fontFamily: letra.extra, fontSize: 42, color: colores.verdeNoche },
});
