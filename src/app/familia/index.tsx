import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Aviso } from '@/components/Aviso';
import { AvisoReglamento } from '@/components/AvisoReglamento';
import { Boton } from '@/components/Boton';
import { Carnet } from '@/components/Carnet';
import { Encabezado } from '@/components/Encabezado';
import { Enlace } from '@/components/Enlace';
import { Pantalla } from '@/components/Pantalla';
import { mensajeDeError } from '@/lib/errores';
import { fechaCorta, formatearMonto } from '@/lib/formato';
import { hoyIso } from '@/lib/meses';
import { useSesion } from '@/lib/sesion';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

type Chico = {
  chico_id: string;
  nombre: string | null;
  apellido: string | null;
  categoria: string | null;
  numero_socio: number | null;
  estado_chico: string | null;
  monto_cuota: number | null;
  debe?: boolean | null;
  deuda?: number | null;
  es_responsable?: boolean;
};

type Cargo = { cargo_id: number; concepto: string; monto: number; vence: string; en_proceso?: boolean };

const sumar = (cargos: Cargo[]) => cargos.reduce((suma, c) => suma + Math.round(c.monto * 100), 0) / 100;

// Pide el link de pago a la Edge Function y lo abre. En la web, en la misma pestaña (una pestaña nueva después de esperar la bloquea el navegador).
async function pagar(chico: string, cargos: number[]): Promise<string | null> {
  const generico = 'No se pudo completar. Probá de nuevo en un rato.';
  try {
    const { data, error } = await supabase.functions.invoke('crear-pago', { body: { chico, cargos } });
    if (error) return (await error.context?.json?.().catch(() => null))?.error ?? generico;
    if (!data?.url) return generico;
    if (Platform.OS === 'web') window.location.assign(data.url);
    else await Linking.openURL(data.url);
    return null;
  } catch {
    return generico;
  }
}

function estado(c: Chico): string {
  if (c.estado_chico === 'baja') return 'Dado de baja';
  return c.numero_socio == null ? 'Pendiente de aprobación' : '';
}

type PropsDeuda = { chico: string; cargos: Cargo[] | null; error: string | null; puedePagar: boolean; releer: () => Promise<void> };

function LoQueDebe({ chico, cargos, error, puedePagar, releer }: PropsDeuda) {
  const [marcados, setMarcados] = useState<number[]>([]);
  const [pagando, setPagando] = useState(false);
  const [errorPago, setErrorPago] = useState<string | null>(null);
  if (error) return <Text accessibilityRole="alert" style={styles.texto}>{error}</Text>;
  if (!cargos) return <ActivityIndicator accessibilityLabel="Cargando" color={colores.verde} />;
  if (cargos.length === 0) return <Text style={styles.texto}>No debés nada.</Text>;
  const hoy = hoyIso();
  // un cargo que pasó a "en proceso" deja de contar aunque haya quedado marcado
  const elegidos = cargos.filter((c) => !c.en_proceso && marcados.includes(c.cargo_id));

  const alternar = (id: number) => setMarcados((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  const irAPagar = async () => {
    setPagando(true);
    const fallo = await pagar(chico, elegidos.map((c) => c.cargo_id));
    setErrorPago(fallo);
    // si falló, puede ser que algo haya cambiado (por ejemplo, otro pago en curso): se vuelve a leer
    if (fallo) await releer();
    setPagando(false);
  };

  return (
    <View>
      {cargos.map((c) => {
        const elegible = puedePagar && !c.en_proceso;
        const marcado = marcados.includes(c.cargo_id);
        const contenido = (
          <>
            {elegible ? <View style={[styles.casilla, marcado ? styles.marcada : null]}>{marcado ? <Text style={styles.tilde}>✓</Text> : null}</View> : null}
            <View style={styles.concepto}>
              <Text style={styles.nombre}>{c.concepto}</Text>
              <Text style={styles.texto}>{`${c.vence < hoy ? 'Venció' : 'Vence'} el ${fechaCorta(c.vence)}`}</Text>
              {c.en_proceso ? <Text style={styles.proceso}>Pago en proceso</Text> : null}
            </View>
            <Text style={styles.nombre}>{formatearMonto(c.monto)}</Text>
          </>
        );
        return elegible ? (
          <Pressable
            key={c.cargo_id}
            accessibilityRole="checkbox"
            accessibilityLabel={`${c.concepto}, ${formatearMonto(c.monto)}`}
            accessibilityState={{ checked: marcado }}
            onPress={() => alternar(c.cargo_id)}
            style={styles.cargo}
          >
            {contenido}
          </Pressable>
        ) : (
          <View key={c.cargo_id} style={styles.cargo}>
            {contenido}
          </View>
        );
      })}
      <View style={styles.cargo}>
        <Text style={styles.nombre}>Total</Text>
        <Text style={styles.nombre}>{formatearMonto(sumar(cargos))}</Text>
      </View>
      {puedePagar ? (
        <View style={styles.pagar}>
          {elegidos.length > 0 ? <Text style={styles.nombre}>{`A pagar: ${formatearMonto(sumar(elegidos))}`}</Text> : null}
          <Aviso texto={errorPago} />
          <Boton texto="Pagar con Mercado Pago" cargando={pagando} deshabilitado={elegidos.length === 0} onPress={irAPagar} />
        </View>
      ) : null}
    </View>
  );
}

export default function Inicio() {
  const { nombre, salir } = useSesion();
  const [chicos, setChicos] = useState<Chico[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pedido = useRef(0);
  // Al tocar un carnet se abre lo que debe ese chico (se lee recién ahí).
  const [abierto, setAbierto] = useState<string | null>(null);
  const [cargos, setCargos] = useState<Cargo[] | null>(null);
  const [errorCargos, setErrorCargos] = useState<string | null>(null);

  const ultimo = useRef<string | null>(null);

  const leerCargos = async (id: string) => {
    let r;
    try {
      r = await supabase.rpc('estado_cuenta', { p_chico: id });
    } catch {
      r = { data: null, error: { message: '' } };
    }
    if (ultimo.current !== id) return;
    if (r.error) setErrorCargos(mensajeDeError(r.error));
    else setCargos((r.data ?? []) as Cargo[]);
  };

  const abrir = async (id: string) => {
    ultimo.current = abierto === id ? null : id;
    if (abierto === id) return setAbierto(null);
    setAbierto(id);
    setCargos(null);
    setErrorCargos(null);
    await leerCargos(id);
  };

  const cargar = useCallback(async () => {
    const mio = ++pedido.current;
    setError(null);
    let resultado;
    try {
      resultado = await supabase.rpc('mis_chicos');
    } catch {
      resultado = { data: null, error: { message: '' } };
    }
    if (mio !== pedido.current) return;
    if (resultado.error) setError(mensajeDeError(resultado.error));
    else setChicos((resultado.data ?? []) as Chico[]);
  }, []);

  useFocusEffect(
    useCallback(() => {
      cargar();
    }, [cargar]),
  );

  return (
    <Pantalla>
      <Encabezado titulo={nombre && !nombre.includes('@') ? `Hola, ${nombre}` : 'Hola'} />
      <AvisoReglamento />
      {error ? (
        <>
          <Text accessibilityRole="alert" style={styles.texto}>
            {error}
          </Text>
          <Boton texto="Reintentar" variante="secundario" onPress={cargar} />
        </>
      ) : chicos === null ? (
        <ActivityIndicator accessibilityLabel="Cargando" color={colores.verde} />
      ) : (
        <>
          {chicos
            .filter((c) => c.estado_chico === 'activo' && c.numero_socio != null)
            .map((c) => (
              <View key={c.chico_id} style={styles.carnet}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Ver cuotas de ${c.nombre} ${c.apellido}${c.debe == null ? '' : c.debe ? ', debe' : ', al día'}`} accessibilityState={{ expanded: abierto === c.chico_id }} onPress={() => abrir(c.chico_id)}>
                  <Carnet nombre={c.nombre ?? ''} apellido={c.apellido ?? ''} categoria={c.categoria} numeroSocio={c.numero_socio as number} debe={c.debe ?? undefined} />
                </Pressable>
                {abierto === c.chico_id ? <LoQueDebe chico={c.chico_id} cargos={cargos} error={errorCargos} puedePagar={c.es_responsable === true} releer={() => leerCargos(c.chico_id)} /> : null}
              </View>
            ))}
          {chicos.length === 0 ? (
            <Text style={styles.texto}>Todavía no cargaste a ningún chico.</Text>
          ) : (
            <View>
              <Text accessibilityRole="header" style={styles.titulo}>
                Tus chicos
              </Text>
              {chicos.map((c) => (
                <View key={c.chico_id} style={styles.fila}>
                  <Text style={styles.nombre}>{c.nombre ? `${c.nombre} ${c.apellido ?? ''}`.trim() : 'Chico pendiente de revisión'}</Text>
                  {estado(c) ? <Text style={styles.texto}>{estado(c)}</Text> : null}
                  {c.categoria && !estado(c) ? <Text style={styles.texto}>{`Categoría ${c.categoria}`}</Text> : null}
                  {c.monto_cuota != null && !estado(c) ? <Text style={styles.texto}>{formatearMonto(c.monto_cuota)}</Text> : null}
                </View>
              ))}
            </View>
          )}
          <Boton texto="Agregar chico" onPress={() => router.push('/familia/agregar')} />
        </>
      )}
      <Boton texto="Emergencias" variante="secundario" onPress={() => router.push('/familia/emergencias')} />
      <Enlace texto="Cerrar sesión" onPress={salir} />
    </Pantalla>
  );
}

const styles = StyleSheet.create({
  titulo: { fontFamily: letra.extra, fontSize: 20, color: colores.verdeNoche, marginBottom: 4 },
  fila: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colores.linea, gap: 2 },
  nombre: { fontFamily: letra.negrita, fontSize: 16, color: colores.verdeNoche },
  texto: { fontFamily: letra.normal, fontSize: 16, color: colores.verdeNoche },
  carnet: { gap: 8 },
  cargo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colores.linea },
  concepto: { flex: 1, gap: 2 },
  casilla: { width: 26, height: 26, borderRadius: 3, borderWidth: 2, borderColor: colores.verdeNoche, alignItems: 'center', justifyContent: 'center' },
  marcada: { backgroundColor: colores.verde, borderColor: colores.verde },
  tilde: { fontFamily: letra.extra, fontSize: 16, color: colores.blanco },
  proceso: { fontFamily: letra.negrita, fontSize: 15, color: colores.verde },
  pagar: { gap: 8, paddingTop: 12, alignItems: 'flex-start' },
});
