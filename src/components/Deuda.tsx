import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Aviso } from '@/components/Aviso';
import { Campo } from '@/components/Campo';
import { Confirmar } from '@/components/Confirmar';
import { Enlace } from '@/components/Enlace';
import { useAccion } from '@/lib/carga';
import { fechaCorta, formatearMonto } from '@/lib/formato';
import { hoyIso } from '@/lib/meses';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

export type Cargo = { cargo_id: number; concepto: string; monto: number; vence: string; es_extra: boolean };

type Props = { chicoId: string; cargos: Cargo[]; alTerminar: () => Promise<void>; puedePerdonar?: boolean };

// Lo que debe un socio, con casillas para elegir qué se cobra (o se perdona) y el total de lo elegido.
export function Deuda({ chicoId, cargos, alTerminar, puedePerdonar = false }: Props) {
  const accion = useAccion(alTerminar);
  const [marcados, setMarcados] = useState<number[]>([]);
  const [motivo, setMotivo] = useState('');
  const [hecho, setHecho] = useState<string | null>(null);
  const hoy = hoyIso();

  const elegidos = cargos.filter((c) => marcados.includes(c.cargo_id));
  const total = elegidos.reduce((suma, c) => suma + Math.round(c.monto * 100), 0) / 100;
  const ids = elegidos.map((c) => c.cargo_id);
  const ocupado = accion.haciendo !== null;
  const sinElegir = ids.length === 0;

  const alternar = (id: number) => {
    setHecho(null);
    setMarcados((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  };

  const cobrar = async () => {
    setHecho(null);
    const ok = await accion.ejecutar('cobrar', () => supabase.rpc('cobrar_efectivo', { p_chico: chicoId, p_cargos: ids }));
    if (ok) {
      setMarcados([]);
      setHecho(`Cobro anotado: ${formatearMonto(total)}.`);
    }
  };

  const perdonar = async () => {
    setHecho(null);
    const ok = await accion.ejecutar('perdonar', () => supabase.rpc('perdonar_deuda', { p_cargos: ids, p_motivo: motivo }));
    if (ok) {
      setMarcados([]);
      setMotivo('');
      setHecho('Deuda perdonada.');
    }
  };

  return (
    <View style={styles.bloque}>
      {cargos.length === 0 ? <Text style={styles.texto}>No debe nada.</Text> : null}
      {cargos.map((c) => {
        const marcado = marcados.includes(c.cargo_id);
        return (
          <Pressable
            key={c.cargo_id}
            accessibilityRole="checkbox"
            accessibilityLabel={`${c.concepto}, ${formatearMonto(c.monto)}`}
            accessibilityState={{ checked: marcado }}
            onPress={() => alternar(c.cargo_id)}
            style={styles.fila}
          >
            <View style={[styles.casilla, marcado ? styles.marcada : null]}>{marcado ? <Text style={styles.tilde}>✓</Text> : null}</View>
            <View style={styles.concepto}>
              <Text style={styles.nombre}>{c.concepto}</Text>
              <Text style={styles.texto}>{`${c.vence < hoy ? 'Venció' : 'Vence'} el ${fechaCorta(c.vence)}`}</Text>
            </View>
            <Text style={styles.monto}>{formatearMonto(c.monto)}</Text>
          </Pressable>
        );
      })}

      {cargos.length > 0 ? (
        <>
          <View style={styles.total}>
            <Enlace texto={ids.length === cargos.length ? 'Desmarcar todo' : 'Marcar todo'} onPress={() => setMarcados(ids.length === cargos.length ? [] : cargos.map((c) => c.cargo_id))} />
            <Text style={styles.nombre}>{`Total elegido: ${formatearMonto(total)}`}</Text>
          </View>
          <Aviso texto={accion.errores.cobrar} />
          <View style={styles.botones}>
            <Confirmar
              texto="Cobrar en efectivo"
              pregunta={`¿Cobraste ${formatearMonto(total)} en efectivo?`}
              cargando={accion.haciendo === 'cobrar'}
              deshabilitado={ocupado || sinElegir}
              alConfirmar={cobrar}
            />
          </View>
          {puedePerdonar ? (
            <View style={styles.perdon}>
              <Campo etiqueta="Motivo del perdón" valor={motivo} alCambiar={setMotivo} />
              <Aviso texto={accion.errores.perdonar} />
              <View style={styles.botones}>
                <Confirmar
                  texto="Perdonar deuda"
                  pregunta={`¿Perdonar ${formatearMonto(total)}?`}
                  cargando={accion.haciendo === 'perdonar'}
                  deshabilitado={ocupado || sinElegir || motivo.trim() === ''}
                  alConfirmar={perdonar}
                />
              </View>
            </View>
          ) : null}
        </>
      ) : null}
      <Aviso texto={hecho} />
    </View>
  );
}

const styles = StyleSheet.create({
  bloque: { gap: 12 },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colores.linea },
  casilla: { width: 26, height: 26, borderRadius: 3, borderWidth: 2, borderColor: colores.verdeNoche, alignItems: 'center', justifyContent: 'center' },
  marcada: { backgroundColor: colores.verde, borderColor: colores.verde },
  tilde: { fontFamily: letra.extra, fontSize: 16, color: colores.blanco },
  concepto: { flex: 1, gap: 2 },
  nombre: { fontFamily: letra.negrita, fontSize: 16, color: colores.verdeNoche },
  texto: { fontFamily: letra.normal, fontSize: 15, color: colores.verdeNoche },
  monto: { fontFamily: letra.negrita, fontSize: 16, color: colores.verdeNoche },
  total: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  botones: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  perdon: { gap: 12, maxWidth: 440, marginTop: 8 },
});
