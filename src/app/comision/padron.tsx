import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { Aviso } from '@/components/Aviso';
import { Boton } from '@/components/Boton';
import { Campo } from '@/components/Campo';
import { Carga } from '@/components/Carga';
import { Celda, Fila, Tabla } from '@/components/Tabla';
import { useAccion, useCarga } from '@/lib/carga';
import { dniTapado, estados, type Chico } from '@/lib/chicos';
import { descargarExcel } from '@/lib/excel-web';
import { filasParaExcel, nombreArchivo, SOLO_EN_COMPU, type ChicoExportado } from '@/lib/excel';
import { mensajeDeError } from '@/lib/errores';
import { formatearMonto } from '@/lib/formato';
import { limpiarDni } from '@/lib/formulario-chico';
import { filtrarPadron } from '@/lib/padron';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

const POR_PAGINA = 1000;

type ChicoPadron = Chico & { dni_final: string };

// La base devuelve hasta 1000 filas por pedido: se pide de a páginas hasta una más corta.
async function leer() {
  const filas: ChicoPadron[] = [];
  for (let desde = 0; ; desde += POR_PAGINA) {
    const r = await supabase
      .from('chicos')
      .select('id, numero_socio, apellido, nombre, dni_final, estado, categorias(nombre), tipos_cuota(nombre, monto)')
      .order('apellido')
      .order('nombre')
      .order('id')
      .range(desde, desde + POR_PAGINA - 1);
    if (r.error) return { data: null, error: r.error };
    const pagina = r.data as unknown as ChicoPadron[];
    filas.push(...pagina);
    if (pagina.length < POR_PAGINA) return { data: filas, error: null };
  }
}

export default function Padron() {
  const { datos, error, recargar } = useCarga<ChicoPadron[]>(leer);
  const [texto, setTexto] = useState('');
  // El DNI completo no está en la pantalla: se busca en la base. Sin id todavía: buscando.
  const [porDni, setPorDni] = useState<{ id?: string | null; error?: string } | null>(null);
  const ultimo = useRef('');
  const buscar = async (t: string) => {
    setTexto(t);
    const dni = limpiarDni(t);
    ultimo.current = dni;
    if (!/^\d{7,8}$/.test(dni)) return setPorDni(null);
    setPorDni({});
    const r = await supabase.rpc('buscar_chico_por_dni', { p_dni: dni });
    if (ultimo.current !== dni) return;
    setPorDni(r.error ? { id: null, error: mensajeDeError(r.error) } : { id: r.data as string | null });
  };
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
  const filas = !datos ? [] : porDni ? datos.filter((c) => c.id === porDni.id) : filtrarPadron(datos, texto);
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
        <Campo etiqueta="Buscar por apellido, nombre, número de socio o DNI" valor={texto} alCambiar={buscar} />
      </View>
      <Aviso texto={porDni?.error} />
      <Carga error={error} cargando={!datos} alReintentar={recargar} />
      {!datos ? null : (
        <>
          <Tabla>
            <Fila encabezado>
              <Celda texto="Socio" ancho={0.6} negrita />
              <Celda texto="Apellido y nombre" ancho={2} negrita />
              <Celda texto="DNI" ancho={1} negrita />
              <Celda texto="Categoría" ancho={1} negrita />
              <Celda texto="Tipo de cuota" ancho={1.6} negrita />
              <Celda texto="Estado" ancho={1} negrita />
            </Fila>
            {filas.map((c) => (
              <Fila key={c.id} etiqueta={`Ver a ${c.apellido}, ${c.nombre}`} alTocar={() => router.push(`/comision/chico/${c.id}`)}>
                <Celda texto={String(c.numero_socio)} ancho={0.6} />
                <Celda texto={`${c.apellido}, ${c.nombre}`} ancho={2} negrita />
                <Celda texto={dniTapado(c.dni_final)} ancho={1} />
                <Celda texto={c.categorias?.nombre ?? '-'} ancho={1} />
                <Celda texto={c.tipos_cuota ? `${c.tipos_cuota.nombre} ${formatearMonto(c.tipos_cuota.monto)}` : '-'} ancho={1.6} />
                <Celda texto={estados[c.estado]} ancho={1} />
              </Fila>
            ))}
          </Tabla>
          {filas.length === 0 && (!porDni || porDni.id !== undefined) ? <Text style={styles.texto}>No hay chicos que coincidan.</Text> : null}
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
