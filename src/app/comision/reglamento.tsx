import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Aviso } from '@/components/Aviso';
import { Boton } from '@/components/Boton';
import { Campo } from '@/components/Campo';
import { Carga } from '@/components/Carga';
import { Confirmar } from '@/components/Confirmar';
import { useAccion, useCarga } from '@/lib/carga';
import { formatearFecha } from '@/lib/formato';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

type Vigente = { version: number; texto: string; creado_en: string };
type Version = { version: number; creado_en: string; quien: string };
type Dato = { clave: string; valor: string };
type Datos = { vigente: Vigente | null; versiones: Version[]; datos: Dato[] };
type Accion = ReturnType<typeof useAccion>;

const datosDelClub = [
  { clave: 'cobertura_medica', etiqueta: 'Cobertura médica' },
  { clave: 'telefono_cobertura', etiqueta: 'Teléfono de la cobertura' },
  { clave: 'contacto_seguro', etiqueta: 'Contacto del seguro' },
  { clave: 'whatsapp_club', etiqueta: 'WhatsApp del club' },
];

async function leer() {
  const [v, h, d] = await Promise.all([supabase.rpc('reglamento_vigente'), supabase.rpc('versiones_reglamento'), supabase.rpc('datos_club')]);
  const error = v.error ?? h.error ?? d.error;
  if (error) return { data: null, error };
  return { data: { vigente: ((v.data as Vigente[]) ?? [])[0] ?? null, versiones: h.data as Version[], datos: d.data as Dato[] }, error: null };
}

function Reglamento({ datos, accion }: { datos: Datos; accion: Accion }) {
  const [borrador, setBorrador] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const texto = borrador ?? datos.vigente?.texto ?? '';
  const cambiar = (t: string) => {
    setAviso(null);
    setBorrador(t);
  };
  const publicar = async () => {
    if (!texto.trim()) return setAviso('Escribí el reglamento.');
    if (texto.trim() === datos.vigente?.texto) return setAviso('No cambiaste el texto.');
    setAviso(null);
    if (await accion.ejecutar('publicar', () => supabase.rpc('publicar_reglamento', { p_texto: texto }))) {
      setBorrador(null);
      setAviso('Publicaste una versión nueva. Las familias ven el aviso en su inicio.');
    }
  };
  return (
    <View style={styles.seccion}>
      <Text accessibilityRole="header" style={styles.subtitulo}>
        Reglamento
      </Text>
      <Text style={styles.texto}>{datos.vigente ? `Versión ${datos.vigente.version}, publicada el ${formatearFecha(datos.vigente.creado_en)}.` : 'Todavía no hay un reglamento publicado.'}</Text>
      <View style={styles.editor}>
        <Campo etiqueta="Texto del reglamento" valor={texto} alCambiar={cambiar} lineas={14} />
      </View>
      <Aviso texto={accion.errores.publicar} />
      {aviso ? <Text style={styles.texto}>{aviso}</Text> : null}
      <View style={styles.botones}>
        <Confirmar
          texto="Publicar versión nueva"
          pregunta="¿Publicar? No se puede borrar ni editar después."
          cargando={accion.haciendo === 'publicar'}
          alConfirmar={publicar}
        />
      </View>
      {datos.versiones.length > 0 ? (
        <View>
          <Text style={styles.nombre}>Versiones publicadas</Text>
          {datos.versiones.map((v, i) => (
            <Text key={v.version} style={styles.fila}>{`Versión ${v.version}${i === 0 ? ' (vigente)' : ''}. ${formatearFecha(v.creado_en)}. ${v.quien}.`}</Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function AvisoDatos({ datos, accion }: { datos: Dato[]; accion: Accion }) {
  const guardado = datos.find((d) => d.clave === 'aviso_datos')?.valor ?? '';
  const [texto, setTexto] = useState(guardado);
  const [aviso, setAviso] = useState<string | null>(null);
  const guardar = async () => {
    setAviso(null);
    const ok = texto.trim() === guardado || (await accion.ejecutar('aviso', () => supabase.rpc('guardar_dato_club', { p_clave: 'aviso_datos', p_valor: texto })));
    if (ok) setAviso('Aviso guardado.');
  };
  return (
    <View style={styles.seccion}>
      <Text accessibilityRole="header" style={styles.subtitulo}>
        Aviso de uso de datos
      </Text>
      <Text style={styles.texto}>Lo leen las familias antes de aceptar. Si lo dejás vacío, se muestra que todavía no está cargado.</Text>
      <View style={styles.editor}>
        <Campo etiqueta="Texto del aviso de uso de datos" valor={texto} alCambiar={setTexto} lineas={10} />
      </View>
      <Aviso texto={accion.errores.aviso} />
      {aviso ? <Text style={styles.texto}>{aviso}</Text> : null}
      <View style={styles.botones}>
        <Boton texto="Guardar aviso" cargando={accion.haciendo === 'aviso'} onPress={guardar} />
      </View>
    </View>
  );
}

function DatosClub({ datos, accion }: { datos: Dato[]; accion: Accion }) {
  const guardados = Object.fromEntries(datos.map((d) => [d.clave, d.valor]));
  const [valores, setValores] = useState<Record<string, string>>(guardados);
  const [aviso, setAviso] = useState<string | null>(null);
  // Un dato vacío se borra: en la app no aparece esa línea.
  const guardar = async () => {
    setAviso(null);
    const ok = await accion.ejecutar('datos', async () => {
      for (const { clave } of datosDelClub) {
        if ((valores[clave] ?? '').trim() === (guardados[clave] ?? '')) continue;
        const r = await supabase.rpc('guardar_dato_club', { p_clave: clave, p_valor: valores[clave] ?? '' });
        if (r.error) return r;
      }
      return { error: null };
    });
    if (ok) setAviso('Datos guardados.');
  };
  return (
    <View style={styles.seccion}>
      <Text accessibilityRole="header" style={styles.subtitulo}>
        Datos del club
      </Text>
      <Text style={styles.texto}>La cobertura y el seguro se ven en la pantalla de emergencias de las familias; el WhatsApp va en la página pública. Si dejás uno vacío, no se muestra.</Text>
      <View style={styles.editor}>
        {datosDelClub.map((d) => (
          <Campo key={d.clave} etiqueta={d.etiqueta} valor={valores[d.clave] ?? ''} alCambiar={(v) => setValores((x) => ({ ...x, [d.clave]: v }))} />
        ))}
      </View>
      <Aviso texto={accion.errores.datos} />
      {aviso ? <Text style={styles.texto}>{aviso}</Text> : null}
      <View style={styles.botones}>
        <Boton texto="Guardar datos" cargando={accion.haciendo === 'datos'} onPress={guardar} />
      </View>
    </View>
  );
}

export default function ReglamentoYDatos() {
  const { datos, error, recargar } = useCarga<Datos>(leer);
  const accion = useAccion(recargar);
  return (
    <View style={styles.pantalla}>
      <Text accessibilityRole="header" style={styles.titulo}>
        Reglamento y datos del club
      </Text>
      <Carga error={error} cargando={!datos} alReintentar={recargar} />
      {datos ? (
        <>
          <Reglamento datos={datos} accion={accion} />
          <AvisoDatos datos={datos.datos} accion={accion} />
          <DatosClub datos={datos.datos} accion={accion} />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { gap: 32 },
  titulo: { fontFamily: letra.extra, fontSize: 28, color: colores.verdeNoche },
  seccion: { gap: 12, paddingTop: 16, borderTopWidth: 2, borderTopColor: colores.verdeNoche },
  subtitulo: { fontFamily: letra.extra, fontSize: 20, color: colores.verdeNoche },
  editor: { maxWidth: 720, gap: 12 },
  botones: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  nombre: { fontFamily: letra.negrita, fontSize: 16, color: colores.verdeNoche },
  texto: { fontFamily: letra.normal, fontSize: 16, color: colores.verdeNoche },
  fila: { fontFamily: letra.normal, fontSize: 15, color: colores.verdeNoche, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colores.linea, maxWidth: 720 },
});
