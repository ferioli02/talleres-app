import { Image } from 'expo-image';
import { Link, usePathname, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { useSesion } from '@/lib/sesion';
import { colores, letra } from '@/lib/tema';

export type EnlacePanel = { texto: string; href: Href; activo: (ruta: string) => boolean };

function Menu({ seccion, enlaces }: { seccion: string; enlaces: EnlacePanel[] }) {
  const { salir, roles } = useSesion();
  const ruta = usePathname();
  return (
    <View style={styles.menu}>
      <View style={styles.enlaces}>
        <View style={styles.marca}>
          <Image source={require('../../assets/images/escudo.png')} accessibilityLabel="Escudo de Talleres" style={styles.escudo} />
          <View>
            <Text style={styles.club}>Talleres</Text>
            <Text style={styles.seccion}>{seccion}</Text>
          </View>
        </View>
        {enlaces.map((e) => {
          const activo = e.activo(ruta);
          // Con asChild el estilo no puede ser un arreglo: en la web rompe la página. Por eso va aplanado.
          return (
            <Link key={e.texto} href={e.href} asChild>
              <Pressable accessibilityRole="link" accessibilityState={{ selected: activo }} style={StyleSheet.flatten([styles.enlace, activo ? styles.activo : null])}>
                <Text style={[styles.textoEnlace, { color: activo ? colores.blanco : colores.verdeNoche }]}>{e.texto}</Text>
              </Pressable>
            </Link>
          );
        })}
        {roles.includes('admin') ? (
          <Link href="/admin" asChild>
            <Pressable accessibilityRole="link" style={styles.enlace}>
              <Text style={styles.textoEnlace}>Administración</Text>
            </Pressable>
          </Link>
        ) : null}
      </View>
      <Pressable accessibilityRole="button" onPress={salir} style={styles.enlace}>
        <Text style={styles.textoEnlace}>Cerrar sesión</Text>
      </Pressable>
    </View>
  );
}

// Menú al costado (arriba si no entra) y la pantalla al lado. Lo usan la comisión y el store.
export function Panel({ seccion, enlaces, children }: { seccion: string; enlaces: EnlacePanel[]; children: ReactNode }) {
  const { width, height } = useWindowDimensions();
  const ancho = width >= 720;
  return (
    <ScrollView style={styles.fondo} contentContainerStyle={[styles.pagina, { minHeight: height }, ancho ? styles.estirar : null]}>
      <Menu seccion={seccion} enlaces={enlaces} />
      <View style={[styles.contenido, ancho ? styles.holgado : styles.angosto]}>
        <View style={styles.columna}>{children}</View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: colores.blanco },
  // Con poco ancho el contenido no entra al lado del menú y baja: el menú queda arriba.
  pagina: { flexGrow: 1, flexDirection: 'row', flexWrap: 'wrap' },
  estirar: { alignContent: 'stretch' },
  menu: { flexGrow: 1, flexShrink: 0, flexBasis: 240, justifyContent: 'space-between', gap: 24, padding: 16, backgroundColor: colores.cal },
  enlaces: { gap: 4 },
  marca: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  escudo: { width: 44, height: 44, borderRadius: 22, overflow: 'hidden' },
  club: { fontFamily: letra.extra, fontSize: 20, color: colores.verdeNoche },
  seccion: { fontFamily: letra.normal, fontSize: 15, color: colores.verdeNoche },
  enlace: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 4 },
  activo: { backgroundColor: colores.verde },
  textoEnlace: { fontFamily: letra.negrita, fontSize: 16, color: colores.verdeNoche },
  contenido: { flexGrow: 999, flexBasis: 0, minWidth: 320 },
  holgado: { paddingVertical: 40, paddingHorizontal: 56 },
  angosto: { paddingVertical: 24, paddingHorizontal: 16 },
  columna: { width: '100%', maxWidth: 1160, gap: 24 },
});
