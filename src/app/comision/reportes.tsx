import { useCallback, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { Aviso } from '@/components/Aviso';
import { Boton } from '@/components/Boton';
import { Carga } from '@/components/Carga';
import { Opciones } from '@/components/Opciones';
import { leerPaginas, useAccion, useCarga } from '@/lib/carga';
import { descargarExcel } from '@/lib/excel-web';
import { fechaCorta, formatearMonto } from '@/lib/formato';
import { imprimir } from '@/lib/imprimir-web';
import { hoyIso, nombrePeriodo, ultimoDia, ultimosPeriodos } from '@/lib/meses';
import {
  filasMorosos,
  filasTesoreria,
  htmlParaImprimir,
  reporteMorosidad,
  reporteTesoreria,
  totalesPorMedio,
  type Moroso,
  type PagoReporte,
} from '@/lib/reporte';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

const EN_COMPU = 'Los reportes se bajan desde la compu.';
const BLOQUEADO = 'El navegador no dejó abrir la hoja para imprimir. Permitilo y probá de nuevo.';

type Accion = ReturnType<typeof useAccion>;

type PropsSeccion = {
  titulo: string;
  clave: string;
  accion: Accion;
  error: string | null;
  cargando: boolean;
  alReintentar: () => void;
  conDatos: boolean;
  excel: () => Promise<unknown>;
  imprimir: () => boolean;
  children: ReactNode;
};

function Seccion({ titulo, clave, accion, error, cargando, alReintentar, conDatos, excel, imprimir: alImprimir, children }: PropsSeccion) {
  const web = Platform.OS === 'web';
  return (
    <View style={styles.seccion}>
      <Text accessibilityRole="header" style={styles.subtitulo}>
        {titulo}
      </Text>
      {children}
      <Carga error={error} cargando={cargando} alReintentar={alReintentar} />
      {web ? (
        <View style={styles.botones}>
          <Boton texto="Bajar Excel" etiqueta={`${titulo}: bajar Excel`} variante="secundario" deshabilitado={!conDatos} cargando={accion.haciendo === `${clave}-excel`} onPress={() =>
              accion.ejecutar(`${clave}-excel`, async () => {
                await excel();
                return { error: null };
              })
            } />
          <Boton
            texto="Imprimir o guardar en PDF"
            etiqueta={`${titulo}: imprimir o guardar en PDF`}
            variante="secundario"
            deshabilitado={!conDatos}
            onPress={() => accion.ejecutar(`${clave}-imprimir`, async () => ({ error: alImprimir() ? null : { message: BLOQUEADO, code: 'P0001' } }))}
          />
        </View>
      ) : (
        <Text style={styles.texto}>{EN_COMPU}</Text>
      )}
      <Aviso texto={accion.errores[`${clave}-excel`] || accion.errores[`${clave}-imprimir`]} />
    </View>
  );
}

function Tesoreria({ accion }: { accion: Accion }) {
  const periodos = ultimosPeriodos(new Date());
  const [periodo, setPeriodo] = useState(periodos[0]);
  // lo que se devuelve a las familias no es plata del club: no entra en el reporte
  // Los pagos van con el mes que se pidió: al cambiar de mes los anteriores quedan a la vista hasta que llegan los nuevos, pero no se pueden bajar.
  const leer = useCallback(async () => {
    const r = await leerPaginas<PagoReporte>((a, b) => supabase.rpc('historial_pagos', { p_desde: periodo, p_hasta: ultimoDia(periodo), p_a_devolver: false }).range(a, b) as never);
    return r.error ? r : { data: { periodo, pagos: r.data }, error: null };
  }, [periodo]);
  const { datos: leidos, error, recargar } = useCarga<{ periodo: string; pagos: PagoReporte[] }>(leer);
  const datos = leidos?.pagos ?? null;
  const actual = leidos?.periodo === periodo;
  const t = datos ? totalesPorMedio(datos) : null;
  return (
    <Seccion
      titulo="Reporte de tesorería"
      clave="tesoreria"
      accion={accion}
      error={error}
      cargando={!datos}
      alReintentar={recargar}
      conDatos={actual && !!datos && datos.length > 0}
      excel={() => descargarExcel(filasTesoreria(datos ?? []), `tesoreria-talleres-${periodo.slice(0, 7)}.xlsx`, [18, 26, 10, 14, 14, 40, 14])}
      imprimir={() => imprimir(htmlParaImprimir(reporteTesoreria(datos ?? [], periodo)))}
    >
      <Opciones etiqueta="Mes" opciones={periodos.map((p, i) => ({ id: i, texto: nombrePeriodo(p) }))} valor={periodos.indexOf(periodo)} alElegir={(i) => setPeriodo(periodos[i])} />
      {datos && t ? (
        datos.length === 0 ? (
          <Text style={styles.texto}>{`No hay pagos en ${nombrePeriodo(periodo)}.`}</Text>
        ) : (
          <View style={styles.lineas}>
            <Text style={styles.resumen}>{`${datos.length} ${datos.length === 1 ? 'pago' : 'pagos'}, ${formatearMonto(t.total)}`}</Text>
            <Text style={styles.texto}>{`En efectivo: ${formatearMonto(t.efectivo)}`}</Text>
            <Text style={styles.texto}>{`Con Mercado Pago: ${formatearMonto(t.mercadopago)}`}</Text>
          </View>
        )
      ) : null}
    </Seccion>
  );
}

function Morosidad({ accion }: { accion: Accion }) {
  const leer = useCallback(() => leerPaginas<Moroso>((a, b) => supabase.rpc('morosos', { p_grupo: null }).range(a, b) as never), []);
  const { datos, error, recargar } = useCarga<Moroso[]>(leer);
  const total = (datos ?? []).reduce((s, m) => s + Math.round(m.total * 100), 0) / 100;
  return (
    <Seccion
      titulo="Reporte de morosidad"
      clave="morosidad"
      accion={accion}
      error={error}
      cargando={!datos}
      alReintentar={recargar}
      conDatos={!!datos && datos.length > 0}
      excel={() => descargarExcel(filasMorosos(datos ?? []), `morosidad-talleres-${hoyIso()}.xlsx`, [16, 22, 22, 14, 14, 20, 14])}
      imprimir={() => imprimir(htmlParaImprimir(reporteMorosidad(datos ?? [], fechaCorta(hoyIso()))))}
    >
      {datos ? (
        datos.length === 0 ? (
          <Text style={styles.texto}>Nadie tiene cuotas vencidas.</Text>
        ) : (
          <Text style={styles.resumen}>{`${datos.length} ${datos.length === 1 ? 'socio debe' : 'socios deben'}, ${formatearMonto(total)}`}</Text>
        )
      ) : null}
    </Seccion>
  );
}

export default function Reportes() {
  const accion = useAccion(useCallback(async () => {}, []));
  return (
    <View style={styles.pantalla}>
      <Text accessibilityRole="header" style={styles.titulo}>
        Reportes
      </Text>
      <Tesoreria accion={accion} />
      <Morosidad accion={accion} />
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { gap: 32 },
  titulo: { fontFamily: letra.extra, fontSize: 28, color: colores.verdeNoche },
  seccion: { gap: 12, paddingTop: 16, borderTopWidth: 2, borderTopColor: colores.verdeNoche },
  subtitulo: { fontFamily: letra.extra, fontSize: 20, color: colores.verdeNoche },
  lineas: { gap: 4 },
  botones: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  resumen: { fontFamily: letra.extra, fontSize: 18, color: colores.verdeNoche },
  texto: { fontFamily: letra.normal, fontSize: 16, color: colores.verdeNoche },
});
