import { useCallback, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { Aviso } from '@/components/Aviso';
import { Boton } from '@/components/Boton';
import { ElegirArchivo } from '@/components/ElegirArchivo';
import { Enlace } from '@/components/Enlace';
import { useAccion } from '@/lib/carga';
import { filasDesdeExcel, MAXIMO_BYTES, mensajesDeErrores, SOLO_EN_COMPU, type FilaPadron } from '@/lib/excel';
import { leerExcel } from '@/lib/excel-web';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

type Resultado = { nuevos: number; actualizados: number; errores: { fila: number; motivo: string }[] };
type Revision = Resultado & { filas: FilaPadron[] };

export default function Importar() {
  const [revision, setRevision] = useState<Revision | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const eleccion = useRef(0);
  const [hecho, setHecho] = useState<Resultado | null>(null);
  const [problemas, setProblemas] = useState<string[]>([]);
  const { haciendo, errores, ejecutar, limpiar } = useAccion(useCallback(async () => {}, []));

  if (Platform.OS !== 'web') {
    return (
      <View style={styles.pantalla}>
        <Text accessibilityRole="header" style={styles.titulo}>
          Importar padrón
        </Text>
        <Text style={styles.texto}>{SOLO_EN_COMPU}</Text>
      </View>
    );
  }

  const llamar = (confirmar: boolean, lista: FilaPadron[], guardar: (r: Resultado) => void) =>
    ejecutar(confirmar ? 'confirmar' : 'revisar', () =>
      Promise.resolve(supabase.rpc('importar_padron', { p_filas: lista, p_confirmar: confirmar })).then((r) => {
        if (!r.error) guardar(r.data as Resultado);
        return r;
      }),
    );

  const elegir = async (archivo: File) => {
    const mio = ++eleccion.current;
    setRevision(null);
    setHecho(null);
    limpiar('confirmar');
    if (archivo.size > MAXIMO_BYTES) {
      setProblemas(['El archivo es muy grande. Dividilo en partes.']);
      return;
    }
    setLeyendo(true);
    let hoja;
    try {
      hoja = filasDesdeExcel((await leerExcel(archivo)) as unknown[][]);
    } catch {
      hoja = { filas: [], errores: ['No se pudo leer el archivo. Tiene que ser un Excel (.xlsx).'] };
    } finally {
      setLeyendo(false);
    }
    if (mio !== eleccion.current) return;
    setProblemas(hoja.errores);
    if (hoja.errores.length === 0) await llamar(false, hoja.filas, (r) => mio === eleccion.current && setRevision({ ...r, filas: hoja.filas }));
  };

  const hayParaImportar = revision !== null && revision.nuevos + revision.actualizados > 0;
  return (
    <View style={styles.pantalla}>
      <Text accessibilityRole="header" style={styles.titulo}>
        Importar padrón
      </Text>
      <Text style={styles.texto}>
        Elegí un Excel con las columnas DNI, Apellido, Nombre, Fecha de nacimiento, Categoría, Tipo de cuota y Número de socio. Primero se revisa y después confirmás.
      </Text>
      <View style={styles.boton}>
        <ElegirArchivo texto="Elegir archivo" alElegir={elegir} deshabilitado={leyendo || haciendo !== null} />
      </View>
      {problemas.map((p) => (
        <Aviso key={p} texto={p} />
      ))}
      <Aviso texto={errores.revisar} />
      {haciendo === 'revisar' ? <Text style={styles.texto}>Revisando el archivo.</Text> : null}
      {revision && !hecho ? (
        <View style={styles.bloque}>
          <Text style={styles.resumen}>{`${revision.nuevos} nuevos, ${revision.actualizados} actualizados, ${revision.errores.length} con errores`}</Text>
          {mensajesDeErrores(revision.errores).map((m) => (
            <Text key={m} style={styles.texto}>
              {m}
            </Text>
          ))}
          {hayParaImportar ? (
            <View style={styles.boton}>
              <Boton texto="Confirmar importación" etiqueta="Confirmar importación" cargando={haciendo === 'confirmar'} onPress={() => llamar(true, revision.filas, setHecho)} />
            </View>
          ) : (
            <Text style={styles.texto}>No hay filas para importar. Corregí el archivo y elegilo de nuevo.</Text>
          )}
          <Aviso texto={errores.confirmar} />
        </View>
      ) : null}
      {hecho ? (
        <View style={styles.bloque}>
          <Text style={styles.resumen}>{`Listo: ${hecho.nuevos} nuevos, ${hecho.actualizados} actualizados.`}</Text>
          <Enlace texto="Volver al padrón" href="/comision/padron" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { gap: 16 },
  titulo: { fontFamily: letra.extra, fontSize: 28, color: colores.verdeNoche },
  texto: { fontFamily: letra.normal, fontSize: 16, color: colores.verdeNoche },
  resumen: { fontFamily: letra.negrita, fontSize: 18, color: colores.verdeNoche },
  bloque: { gap: 8 },
  boton: { alignSelf: 'flex-start' },
});
