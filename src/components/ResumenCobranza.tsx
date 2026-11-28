import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Carga } from '@/components/Carga';
import { useCarga } from '@/lib/carga';
import { formatearMonto } from '@/lib/formato';
import { hoyIso, nombrePeriodo } from '@/lib/meses';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

type Resumen = {
  esperado: number;
  cobrado: number;
  cobrado_efectivo: number;
  cobrado_mp: number;
  cobrado_store: number;
  socios_deben: number;
  pendientes_aprobacion: number;
};
type Mora = { meses_adeudados: '1' | '2' | '3+'; socios: number; total: number };
type Datos = { resumen: Resumen; mora: Mora[] };

const CADA = 30000;
const plazos = { '1': '1 mes', '2': '2 meses', '3+': '3 meses o más' };

async function leer() {
  const [r, m] = await Promise.all([supabase.rpc('resumen_cobranza', { p_mes: null }), supabase.rpc('morosidad')]);
  const error = r.error ?? m.error;
  if (error) return { data: null, error };
  return { data: { resumen: (r.data as Resumen[])[0], mora: m.data as Mora[] }, error: null };
}

const socios = (n: number) => `${n} ${n === 1 ? 'socio' : 'socios'}`;

function Cifra({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <View style={styles.cifra}>
      <Text style={styles.etiqueta}>{etiqueta}</Text>
      <Text style={styles.valor}>{valor}</Text>
    </View>
  );
}

// Cómo viene la cobranza del mes y quién debe. Se vuelve a leer al volver a la pantalla (por ejemplo, después de cobrar) y cada 30 segundos.
export function ResumenCobranza() {
  const { datos, error, recargar } = useCarga<Datos>(leer);
  useEffect(() => {
    const reloj = setInterval(recargar, CADA);
    return () => clearInterval(reloj);
  }, [recargar]);
  const r = datos?.resumen;
  return (
    <View style={styles.bloque}>
      <Text accessibilityRole="header" style={styles.titulo}>
        {`Cobranza de ${nombrePeriodo(hoyIso())}`}
      </Text>
      <Carga error={error} cargando={!datos} alReintentar={recargar} />
      {datos && r ? (
        <>
          <View style={styles.cifras}>
            <Cifra etiqueta="Esperado" valor={formatearMonto(r.esperado)} />
            <Cifra etiqueta="Cobrado" valor={formatearMonto(r.cobrado)} />
            <Cifra etiqueta="En efectivo" valor={formatearMonto(r.cobrado_efectivo)} />
            <Cifra etiqueta="Con Mercado Pago" valor={formatearMonto(r.cobrado_mp)} />
            <Cifra etiqueta="Cobró el store" valor={formatearMonto(r.cobrado_store)} />
          </View>
          <Text style={styles.texto}>{r.socios_deben === 0 ? 'Nadie tiene cuotas vencidas.' : `${socios(r.socios_deben)} con cuotas vencidas.`}</Text>
          {r.pendientes_aprobacion > 0 ? <Text style={styles.texto}>{`${r.pendientes_aprobacion} para aprobar.`}</Text> : null}
          <Text accessibilityRole="header" style={styles.subtitulo}>
            Cuánto hace que deben
          </Text>
          <View>
            {datos.mora.map((m) => (
              <View key={m.meses_adeudados} style={styles.fila}>
                <View style={styles.plazo}>
                  <Text style={styles.nombre}>{plazos[m.meses_adeudados]}</Text>
                  <Text style={styles.texto}>{socios(m.socios)}</Text>
                </View>
                <Text style={styles.nombre}>{formatearMonto(m.total)}</Text>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bloque: { gap: 12 },
  titulo: { fontFamily: letra.extra, fontSize: 22, color: colores.verdeNoche },
  subtitulo: { fontFamily: letra.extra, fontSize: 18, color: colores.verdeNoche, marginTop: 8 },
  cifras: { flexDirection: 'row', flexWrap: 'wrap', gap: 24 },
  cifra: { borderLeftWidth: 3, borderLeftColor: colores.verde, paddingLeft: 12, minWidth: 140 },
  etiqueta: { fontFamily: letra.normal, fontSize: 14, color: colores.verdeNoche },
  valor: { fontFamily: letra.extra, fontSize: 22, color: colores.verdeNoche },
  fila: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colores.linea, maxWidth: 520 },
  nombre: { fontFamily: letra.negrita, fontSize: 16, color: colores.verdeNoche },
  plazo: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  texto: { fontFamily: letra.normal, fontSize: 16, color: colores.verdeNoche },
});
