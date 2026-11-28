import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Boton } from '@/components/Boton';
import { Campo } from '@/components/Campo';
import { Carga } from '@/components/Carga';
import { Opciones } from '@/components/Opciones';
import { useCarga } from '@/lib/carga';
import { formatearFecha, formatearMonto, leerFecha } from '@/lib/formato';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

type Pago = {
  pago_id: number;
  fecha: string;
  chico: string;
  numero_socio: number;
  medio: 'efectivo' | 'mercadopago';
  cobro: 'familia' | 'comision' | 'store';
  conceptos: string[];
  total: number;
  a_devolver: boolean;
};
type Filtros = { desde: string | null; hasta: string | null; medio: string | null; cobro: string | null; devolver: boolean | null };

const medios = [
  { id: 0, texto: 'Todos', valor: null },
  { id: 1, texto: 'Efectivo', valor: 'efectivo' },
  { id: 2, texto: 'Mercado Pago', valor: 'mercadopago' },
];
const cobradores = [
  { id: 0, texto: 'Todos', valor: null },
  { id: 1, texto: 'Familia', valor: 'familia' },
  { id: 2, texto: 'Comisión', valor: 'comision' },
  { id: 3, texto: 'Store', valor: 'store' },
];
const mostrar = [
  { id: 0, texto: 'Todos', valor: null },
  { id: 1, texto: 'Solo para devolver', valor: true },
];
const textoDe = (lista: typeof medios, valor: string) => lista.find((x) => x.valor === valor)?.texto ?? valor;

// Los pagos anotados, del más nuevo al más viejo, con filtros por día, medio y quién cobró.
export function HistorialPagos() {
  const [filtros, setFiltros] = useState<Filtros>({ desde: null, hasta: null, medio: null, cobro: null, devolver: null });
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [fechaMala, setFechaMala] = useState<string | null>(null);

  const leer = useCallback(
    () => supabase.rpc('historial_pagos', { p_desde: filtros.desde, p_hasta: filtros.hasta, p_medio: filtros.medio, p_cobro: filtros.cobro, p_a_devolver: filtros.devolver }),
    [filtros],
  );
  const { datos, error, recargar } = useCarga<Pago[]>(leer);

  const filtrarFechas = () => {
    const d = desde.trim() ? leerFecha(desde) : null;
    const h = hasta.trim() ? leerFecha(hasta) : null;
    if ((desde.trim() && !d) || (hasta.trim() && !h)) return setFechaMala('Revisá las fechas. Escribilas como 27/11/2026.');
    setFechaMala(null);
    setFiltros((f) => ({ ...f, desde: d, hasta: h }));
  };

  // lo que se devuelve no es plata del club: va aparte del total
  const sumar = (lista: Pago[]) => lista.reduce((suma, p) => suma + Math.round(p.total * 100), 0) / 100;
  const total = sumar((datos ?? []).filter((p) => !p.a_devolver));
  const aDevolver = sumar((datos ?? []).filter((p) => p.a_devolver));

  return (
    <View style={styles.pantalla}>
      <Opciones etiqueta="Medio" opciones={medios} valor={medios.find((m) => m.valor === filtros.medio)?.id ?? 0} alElegir={(id) => setFiltros((f) => ({ ...f, medio: medios[id].valor }))} />
      <Opciones etiqueta="Quién cobró" opciones={cobradores} valor={cobradores.find((m) => m.valor === filtros.cobro)?.id ?? 0} alElegir={(id) => setFiltros((f) => ({ ...f, cobro: cobradores[id].valor }))} />
      <Opciones etiqueta="Mostrar" opciones={mostrar} valor={filtros.devolver ? 1 : 0} alElegir={(id) => setFiltros((f) => ({ ...f, devolver: mostrar[id].valor }))} />
      <View style={styles.fechas}>
        <View style={styles.fecha}>
          <Campo etiqueta="Desde (día/mes/año)" valor={desde} alCambiar={setDesde} />
        </View>
        <View style={styles.fecha}>
          <Campo etiqueta="Hasta (día/mes/año)" valor={hasta} alCambiar={setHasta} error={fechaMala ?? undefined} />
        </View>
      </View>
      <View style={styles.botones}>
        <Boton texto="Filtrar por fecha" variante="secundario" onPress={filtrarFechas} />
      </View>

      <Carga error={error} cargando={!datos} alReintentar={recargar} />
      {!datos ? null : datos.length === 0 ? (
        <Text style={styles.texto}>No hay pagos con esos filtros.</Text>
      ) : (
        <>
          <Text style={styles.resumen}>{`${datos.length} ${datos.length === 1 ? 'pago' : 'pagos'}, ${formatearMonto(total)} en total`}</Text>
          {aDevolver > 0 ? <Text style={styles.nombre}>{`Para devolver: ${formatearMonto(aDevolver)}`}</Text> : null}
          <View>
            {datos.map((p) => (
              <View key={p.pago_id} style={styles.pago}>
                <View style={styles.cabeza}>
                  <Text style={styles.nombre}>{`${p.chico} (socio ${p.numero_socio})`}</Text>
                  <Text style={styles.nombre}>{formatearMonto(p.total)}</Text>
                </View>
                {p.a_devolver ? <Text style={styles.devolver}>Para devolver</Text> : null}
                <Text style={styles.texto}>{`${formatearFecha(p.fecha)}. ${textoDe(medios, p.medio)}. Cobró: ${textoDe(cobradores, p.cobro)}.`}</Text>
                {p.conceptos.map((c, i) => (
                  <Text key={i} style={styles.texto}>
                    {c}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { gap: 16 },
  fechas: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  fecha: { flexGrow: 1, flexBasis: 200, maxWidth: 260 },
  botones: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  resumen: { fontFamily: letra.extra, fontSize: 18, color: colores.verdeNoche },
  pago: { gap: 2, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colores.linea },
  cabeza: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  nombre: { fontFamily: letra.negrita, fontSize: 16, color: colores.verdeNoche },
  texto: { fontFamily: letra.normal, fontSize: 15, color: colores.verdeNoche },
  devolver: { alignSelf: 'flex-start', fontFamily: letra.negrita, fontSize: 15, color: colores.verdeNoche, backgroundColor: colores.amarilla, paddingHorizontal: 6 },
});
