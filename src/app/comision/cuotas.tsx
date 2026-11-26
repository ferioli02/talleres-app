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
import { leerMonto } from '@/lib/formato-monto-entrada';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

type Tipo = { id: number; nombre: string; monto: number; activo: boolean };
type Datos = { tipos: Tipo[]; categorias: { id: number; nombre: string }[] };

async function leer() {
  const [t, c] = await Promise.all([
    supabase.from('tipos_cuota').select('id, nombre, monto, activo').order('nombre'),
    supabase.from('categorias').select('id, nombre').order('id'),
  ]);
  const error = t.error ?? c.error;
  if (error) return { data: null, error };
  return { data: { tipos: t.data as Tipo[], categorias: c.data as Datos['categorias'] }, error: null };
}

export default function Cuotas() {
  const { datos, error, recargar } = useCarga<Datos>(leer);
  const accion = useAccion(recargar);
  const [editando, setEditando] = useState<number | null>(null);
  const [nombre, setNombre] = useState('');
  const [monto, setMonto] = useState('');
  const [activo, setActivo] = useState(true);
  const [local, setLocal] = useState<string | null>(null);
  const [categoria, setCategoria] = useState('');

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

  return (
    <View style={styles.pantalla}>
      <Text accessibilityRole="header" style={styles.titulo}>
        Tipos de cuota
      </Text>
      <Carga error={error} cargando={!datos} alReintentar={recargar} />
      {!datos ? null : (
        <>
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
  subtitulo: { fontFamily: letra.extra, fontSize: 20, color: colores.verdeNoche },
  texto: { fontFamily: letra.normal, fontSize: 16, color: colores.verdeNoche },
  formulario: { maxWidth: 440, gap: 12 },
  botones: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
