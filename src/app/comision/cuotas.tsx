import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Aviso } from '@/components/Aviso';
import { Boton } from '@/components/Boton';
import { Campo } from '@/components/Campo';
import { Carga } from '@/components/Carga';
import { Opciones } from '@/components/Opciones';
import { Celda, CeldaAcciones, Fila, Tabla } from '@/components/Tabla';
import { useAccion, useCarga } from '@/lib/carga';
import { formatearMonto } from '@/lib/formato';
import { nombrePeriodo, periodosParaElegir, yaVencio } from '@/lib/meses';
import { leerMonto } from '@/lib/formato-monto-entrada';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

type Tipo = { id: number; nombre: string; monto: number; activo: boolean };
type Mes = { periodo: string; extras: { id: number; concepto: string; monto: number }[] };
type Datos = { tipos: Tipo[]; categorias: { id: number; nombre: string }[]; meses: Mes[] };

async function leer() {
  const [t, c, m] = await Promise.all([
    supabase.from('tipos_cuota').select('id, nombre, monto, activo').order('nombre'),
    supabase.from('categorias').select('id, nombre').order('id'),
    supabase.from('meses').select('periodo, extras(id, concepto, monto)').order('periodo', { ascending: false }),
  ]);
  const error = t.error ?? c.error ?? m.error;
  if (error) return { data: null, error };
  return { data: { tipos: t.data as Tipo[], categorias: c.data as Datos['categorias'], meses: m.data as Mes[] }, error: null };
}

const cargos = (n: number) => (n === 1 ? '1 cargo' : `${n} cargos`);

export default function Cuotas() {
  const { datos, error, recargar } = useCarga<Datos>(leer);
  const accion = useAccion(recargar);
  const [editando, setEditando] = useState<number | null>(null);
  const [nombre, setNombre] = useState('');
  const [monto, setMonto] = useState('');
  const [activo, setActivo] = useState(true);
  const [local, setLocal] = useState<string | null>(null);
  const [categoria, setCategoria] = useState('');
  const [mes, setMes] = useState<string | null>(null);
  const [pidiendo, setPidiendo] = useState(false);
  const [avisoMes, setAvisoMes] = useState<string | null>(null);
  const [mesExtra, setMesExtra] = useState<string | null>(null);
  const [concepto, setConcepto] = useState('');
  const [montoExtra, setMontoExtra] = useState('');
  const [localExtra, setLocalExtra] = useState<string | null>(null);
  const [avisoExtra, setAvisoExtra] = useState<string | null>(null);
  const [pidiendoExtra, setPidiendoExtra] = useState(false);

  const limpiar = () => {
    setEditando(null);
    setNombre('');
    setMonto('');
    setActivo(true);
    setLocal(null);
    accion.limpiar('tipo');
  };

  const editar = (t: Tipo) => {
    setEditando(t.id);
    setNombre(t.nombre);
    setMonto(String(t.monto).replace('.', ','));
    setActivo(t.activo);
    setLocal(null);
  };

  const guardarTipo = async () => {
    const valor = leerMonto(monto);
    if (valor == null) return setLocal('Revisá el monto.');
    setLocal(null);
    const ok = await accion.ejecutar('tipo', () => supabase.rpc('guardar_tipo_cuota', { p_id: editando, p_nombre: nombre, p_monto: valor, p_activo: activo }));
    if (ok) limpiar();
  };

  const guardarCategoria = async () => {
    const ok = await accion.ejecutar('categoria', () => supabase.rpc('guardar_categoria', { p_nombre: categoria }));
    if (ok) setCategoria('');
  };

  const habilitar = async () => {
    if (!mes) return setAvisoMes('Elegí un mes.');
    setAvisoMes(null);
    setPidiendo(false);
    let creados = 0;
    const ok = await accion.ejecutar('mes', async () => {
      const r = await supabase.rpc('habilitar_mes', { p_periodo: mes });
      creados = Number(r.data);
      return r;
    });
    if (ok) {
      setMes(null);
      setAvisoMes(`${nombrePeriodo(mes)} habilitado. ${creados === 0 ? 'No se creó ningún cargo nuevo.' : `Se ${creados === 1 ? 'creó' : 'crearon'} ${cargos(creados)}.`}`);
    }
  };

  const tocarHabilitar = () => {
    if (mes && yaVencio(mes, new Date())) return setPidiendo(true);
    habilitar();
  };

  const tocarExtra = () => {
    if (!mesExtra) return setLocalExtra('Elegí el mes.');
    if (leerMonto(montoExtra) == null) return setLocalExtra('Revisá el monto.');
    setLocalExtra(null);
    if (yaVencio(mesExtra, new Date())) return setPidiendoExtra(true);
    agregarExtra();
  };

  const agregarExtra = async () => {
    const valor = leerMonto(montoExtra) as number;
    setPidiendoExtra(false);
    setAvisoExtra(null);
    let creados = 0;
    const ok = await accion.ejecutar('extra', async () => {
      const r = await supabase.rpc('agregar_extra', { p_periodo: mesExtra, p_concepto: concepto, p_monto: valor });
      creados = Number(r.data);
      return r;
    });
    if (ok) {
      setConcepto('');
      setMontoExtra('');
      setAvisoExtra(`Extra agregado a ${creados === 1 ? '1 socio' : `${creados} socios`}.`);
    }
  };

  const habilitados = datos?.meses.map((m) => m.periodo) ?? [];
  const porHabilitar = periodosParaElegir(new Date()).filter((p) => !habilitados.includes(p));
  const mesesParaExtra = [...(datos?.meses ?? [])].reverse().map((m, i) => ({ id: i, periodo: m.periodo }));

  return (
    <View style={styles.pantalla}>
      <Text accessibilityRole="header" style={styles.titulo}>
        Cuotas
      </Text>
      <Carga error={error} cargando={!datos} alReintentar={recargar} />
      {!datos ? null : (
        <>
          <Text accessibilityRole="header" style={styles.subtitulo}>
            Tipos de cuota
          </Text>
          <Tabla minimo={520}>
            <Fila encabezado>
              <Celda texto="Nombre" ancho={2} negrita />
              <Celda texto="Monto" ancho={1.4} negrita />
              <Celda texto="Activo" ancho={0.8} negrita />
              <Celda texto="Acciones" ancho={1} negrita />
            </Fila>
            {datos.tipos.map((t) => (
              <Fila key={t.id}>
                <Celda texto={t.nombre} ancho={2} negrita />
                <Celda texto={formatearMonto(t.monto)} ancho={1.4} />
                <Celda texto={t.activo ? 'Sí' : 'No'} ancho={0.8} />
                <CeldaAcciones>
                  <Boton texto={`Editar ${t.nombre}`} variante="secundario" onPress={() => editar(t)} />
                </CeldaAcciones>
              </Fila>
            ))}
          </Tabla>

          <View style={styles.formulario}>
            <Text accessibilityRole="header" style={styles.subtitulo}>
              {editando == null ? 'Nuevo tipo de cuota' : 'Editar tipo de cuota'}
            </Text>
            <Campo etiqueta="Nombre del tipo de cuota" valor={nombre} alCambiar={setNombre} />
            <Campo etiqueta="Monto" valor={monto} alCambiar={setMonto} tipo="numero" error={local ?? undefined} />
            <Opciones
              etiqueta="Activo"
              opciones={[
                { id: 1, texto: 'Sí' },
                { id: 0, texto: 'No' },
              ]}
              valor={activo ? 1 : 0}
              alElegir={(id) => setActivo(id === 1)}
            />
            <Aviso texto={accion.errores.tipo} />
            <View style={styles.botones}>
              <Boton texto="Guardar tipo de cuota" cargando={accion.haciendo === 'tipo'} onPress={guardarTipo} />
              {editando != null ? <Boton texto="Cancelar" variante="secundario" onPress={limpiar} /> : null}
            </View>
          </View>

          <Text accessibilityRole="header" style={styles.subtitulo}>
            Meses que se cobran
          </Text>
          {datos.meses.length === 0 ? <Text style={styles.texto}>Todavía no hay meses habilitados.</Text> : null}
          {datos.meses.map((m) => (
            <View key={m.periodo} style={styles.mes}>
              <Text style={styles.nombre}>{nombrePeriodo(m.periodo)}</Text>
              {m.extras.map((e) => (
                <Text key={e.id} style={styles.texto}>{`Extra: ${e.concepto}, ${formatearMonto(e.monto)}`}</Text>
              ))}
            </View>
          ))}
          <View style={styles.formulario}>
            <Opciones
              etiqueta="Mes a habilitar"
              opciones={porHabilitar.map((p, i) => ({ id: i, texto: nombrePeriodo(p) }))}
              valor={mes ? porHabilitar.indexOf(mes) : null}
              alElegir={(i) => {
                setMes(porHabilitar[i]);
                setPidiendo(false);
                setAvisoMes(null);
              }}
            />
            <Aviso texto={avisoMes ?? accion.errores.mes} />
            {pidiendo ? (
              <>
                <Text style={styles.nombre}>Ese mes ya venció: quienes no paguen van a figurar con Debe. ¿Habilitarlo igual?</Text>
                <View style={styles.botones}>
                  <Boton texto="Habilitarlo igual" cargando={accion.haciendo === 'mes'} onPress={habilitar} />
                  <Boton texto="Cancelar" variante="secundario" onPress={() => setPidiendo(false)} />
                </View>
              </>
            ) : (
              <View style={styles.botones}>
                <Boton texto="Habilitar mes" cargando={accion.haciendo === 'mes'} onPress={tocarHabilitar} />
              </View>
            )}
          </View>

          {datos.meses.length > 0 ? (
            <View style={styles.formulario}>
              <Text accessibilityRole="header" style={styles.subtitulo}>
                Agregar un extra
              </Text>
              <Opciones
                etiqueta="Mes del extra"
                opciones={mesesParaExtra.map((m) => ({ id: m.id, texto: nombrePeriodo(m.periodo) }))}
                valor={mesesParaExtra.find((m) => m.periodo === mesExtra)?.id ?? null}
                alElegir={(i) => {
                  setMesExtra(mesesParaExtra[i].periodo);
                  setPidiendoExtra(false);
                }}
              />
              <Campo etiqueta="Concepto del extra" valor={concepto} alCambiar={setConcepto} />
              <Campo etiqueta="Monto del extra" valor={montoExtra} alCambiar={setMontoExtra} tipo="numero" error={localExtra ?? undefined} />
              <Aviso texto={avisoExtra ?? accion.errores.extra} />
              {pidiendoExtra ? (
                <>
                  <Text style={styles.nombre}>Ese mes ya venció: quienes no paguen van a figurar con Debe. ¿Agregarlo igual?</Text>
                  <View style={styles.botones}>
                    <Boton texto="Agregarlo igual" cargando={accion.haciendo === 'extra'} onPress={agregarExtra} />
                    <Boton texto="Cancelar" variante="secundario" onPress={() => setPidiendoExtra(false)} />
                  </View>
                </>
              ) : (
                <View style={styles.botones}>
                  <Boton texto="Agregar extra" cargando={accion.haciendo === 'extra'} onPress={tocarExtra} />
                </View>
              )}
            </View>
          ) : null}

          <Text accessibilityRole="header" style={styles.subtitulo}>
            Categorías
          </Text>
          <Text style={styles.texto}>{datos.categorias.length ? datos.categorias.map((c) => c.nombre).join(', ') : 'Todavía no hay categorías.'}</Text>
          <View style={styles.formulario}>
            <Campo etiqueta="Nombre de la categoría" valor={categoria} alCambiar={setCategoria} />
            <Aviso texto={accion.errores.categoria} />
            <View style={styles.botones}>
              <Boton texto="Agregar categoría" cargando={accion.haciendo === 'categoria'} onPress={guardarCategoria} />
            </View>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { gap: 16 },
  titulo: { fontFamily: letra.extra, fontSize: 28, color: colores.verdeNoche },
  subtitulo: { fontFamily: letra.extra, fontSize: 20, color: colores.verdeNoche, marginTop: 8 },
  texto: { fontFamily: letra.normal, fontSize: 16, color: colores.verdeNoche },
  nombre: { fontFamily: letra.negrita, fontSize: 16, color: colores.verdeNoche },
  mes: { gap: 2, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colores.linea },
  formulario: { maxWidth: 440, gap: 12 },
  botones: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
