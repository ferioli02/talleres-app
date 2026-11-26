import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { Aviso } from '@/components/Aviso';
import { Boton } from '@/components/Boton';
import { Campo } from '@/components/Campo';
import { Carga } from '@/components/Carga';
import { Celda, Fila, Tabla } from '@/components/Tabla';
import { useAccion, useCarga } from '@/lib/carga';
import { estados, type Chico } from '@/lib/chicos';
import { descargarExcel } from '@/lib/excel-web';
import { filasParaExcel, nombreArchivo, SOLO_EN_COMPU, type ChicoExportado } from '@/lib/excel';
import { formatearMonto } from '@/lib/formato';
import { filtrarPadron } from '@/lib/padron';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

const POR_PAGINA = 1000;

// La base devuelve hasta 1000 filas por pedido: se pide de a páginas hasta una más corta.
async function leer() {
  const filas: Chico[] = [];
  for (let desde = 0; ; desde += POR_PAGINA) {
    const r = await supabase
      .from('chicos')
      .select('id, numero_socio, apellido, nombre, estado, categorias(nombre), tipos_cuota(nombre, monto)')
      .order('apellido')
      .order('nombre')
      .order('id')
      .range(desde, desde + POR_PAGINA - 1);
    if (r.error) return { data: null, error: r.error };
    const pagina = r.data as unknown as Chico[];
    filas.push(...pagina);
    if (pagina.length < POR_PAGINA) return { data: filas, error: null };
  }
}

export default function Padron() {
  const { datos, error, recargar } = useCarga<Chico[]>(leer);
  const [texto, setTexto] = useState('');
  const { haciendo, errores, ejecutar } = useAccion(useCallback(async () => {}, []));
  const exportar = () =>
    ejecutar('exportar', async () => {
      const chicos: ChicoExportado[] = [];
      for (let desde = 0; ; desde += POR_PAGINA) {
        const r = await supabase.rpc('exportar_padron').order('numero_socio').range(desde, desde + POR_PAGINA - 1);
        if (r.error) return r;
        const pagina = r.data as unknown as ChicoExportado[];
        chicos.push(...pagina);
        if (pagina.length < POR_PAGINA) break;
      }
      await descargarExcel(filasParaExcel(chicos), nombreArchivo(new Date()));
      return { error: null };
    });
  const filas = datos ? filtrarPadron(datos, texto) : [];
  return (
    <View style={styles.pantalla}>
      <Text accessibilityRole="header" style={styles.titulo}>
        Padrón
      </Text>
      {Platform.OS === 'web' ? (
        <View style={styles.botones}>
          <Boton texto="Importar desde Excel" variante="secundario" onPress={() => router.push('/comision/importar')} />
          <Boton texto="Exportar a Excel" variante="secundario" cargando={haciendo === 'exportar'} onPress={exportar} />
        </View>
      ) : (
        <Text style={styles.texto}>{SOLO_EN_COMPU}</Text>
      )}
      <Aviso texto={errores.exportar} />
      <View style={styles.buscador}>
        <Campo etiqueta="Buscar por apellido, nombre o número de socio" valor={texto} alCambiar={setTexto} />
      </View>
      <Carga error={error} cargando={!datos} alReintentar={recargar} />
      {!datos ? null : (
        <>
          <Tabla>
            <Fila encabezado>
              <Celda texto="Socio" ancho={0.6} negrita />
              <Celda texto="Apellido y nombre" ancho={2} negrita />
              <Celda texto="Categoría" ancho={1} negrita />
              <Celda texto="Tipo de cuota" ancho={1.6} negrita />
              <Celda texto="Estado" ancho={1} negrita />
            </Fila>
            {filas.map((c) => (
              <Fila key={c.id} etiqueta={`Ver a ${c.apellido}, ${c.nombre}`} alTocar={() => router.push(`/comision/chico/${c.id}`)}>
                <Celda texto={String(c.numero_socio)} ancho={0.6} />
                <Celda texto={`${c.apellido}, ${c.nombre}`} ancho={2} negrita />
                <Celda texto={c.categorias?.nombre ?? '-'} ancho={1} />
                <Celda texto={c.tipos_cuota ? `${c.tipos_cuota.nombre} ${formatearMonto(c.tipos_cuota.monto)}` : '-'} ancho={1.6} />
                <Celda texto={estados[c.estado]} ancho={1} />
              </Fila>
            ))}
          </Tabla>
          {filas.length === 0 ? <Text style={styles.texto}>No hay chicos que coincidan.</Text> : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { gap: 16 },
  titulo: { fontFamily: letra.extra, fontSize: 28, color: colores.verdeNoche },
  botones: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  buscador: { maxWidth: 440 },
  texto: { fontFamily: letra.normal, fontSize: 16, color: colores.verdeNoche },
});
