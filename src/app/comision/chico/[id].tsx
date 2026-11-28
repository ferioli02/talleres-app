import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Aviso } from '@/components/Aviso';
import { Boton } from '@/components/Boton';
import { Carga } from '@/components/Carga';
import { Confirmar } from '@/components/Confirmar';
import { Deuda, type Cargo } from '@/components/Deuda';
import { Enlace } from '@/components/Enlace';
import { MarcaDatos } from '@/components/MarcaDatos';
import { Opciones } from '@/components/Opciones';
import { useAccion, useCarga } from '@/lib/carga';
import { estados, type Chico } from '@/lib/chicos';
import { fechaCorta, formatearMonto } from '@/lib/formato';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

type Detalle = Chico & { dni: string; fecha_nacimiento: string; tipo_cuota_id: number | null };
type Adulto = { adulto_id: string; nombre: string; es_responsable: boolean; estado: 'pendiente' | 'aprobado'; datos_coinciden: boolean | null };
type Datos = { chico: Detalle; adultos: Adulto[]; tipos: { id: number; nombre: string }[]; cargos: Cargo[] };

export default function DetalleChico() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const leer = useCallback(async () => {
    // DNI (tapado) y fecha vienen descifrados de la base; las columnas cifradas no se leen.
    const [c, d, v, t, g] = await Promise.all([
      supabase
        .from('chicos')
        .select('id, nombre, apellido, numero_socio, estado, tipo_cuota_id, categorias(nombre), tipos_cuota(nombre, monto)')
        .eq('id', id)
        .maybeSingle(),
      supabase.rpc('detalle_chico', { p_chico: id }).maybeSingle(),
      supabase.from('vinculos').select('adulto_id, es_responsable, estado, datos_coinciden').eq('chico_id', id),
      supabase.from('tipos_cuota').select('id, nombre').eq('activo', true).order('nombre'),
      supabase.rpc('estado_cuenta', { p_chico: id }),
    ]);
    const error = c.error ?? d.error ?? v.error ?? t.error ?? g.error;
    if (error) return { data: null, error };
    if (!c.data || !d.data) return { data: null, error: { message: 'Ese chico no existe.', code: 'P0001' } };
    const vinculos = v.data as Omit<Adulto, 'nombre'>[];
    const p = vinculos.length ? await supabase.from('perfiles').select('id, nombre').in('id', vinculos.map((x) => x.adulto_id)) : { data: [], error: null };
    if (p.error) return { data: null, error: p.error };
    const nombres = new Map((p.data as { id: string; nombre: string }[]).map((x) => [x.id, x.nombre]));
    const adultos = vinculos.map((x) => ({ ...x, nombre: nombres.get(x.adulto_id) ?? 'Sin nombre' }));
    return { data: { chico: { ...(c.data as object), ...(d.data as object) } as Detalle, adultos, tipos: t.data as Datos['tipos'], cargos: g.data as Cargo[] }, error: null };
  }, [id]);

  const { datos, error, recargar } = useCarga<Datos>(leer);
  const accion = useAccion(recargar);
  const [tipo, setTipo] = useState<number | null>(null);
  const [falta, setFalta] = useState(false);
  const ocupado = accion.haciendo !== null;

  return (
    <View style={styles.pantalla}>
      <View style={styles.volver}>
        <Enlace texto="Volver al padrón" href="/comision/padron" />
      </View>
      <Carga error={error} cargando={!datos} alReintentar={recargar} />
      {!datos ? null : (
        <>
          <Text accessibilityRole="header" style={styles.titulo}>{`${datos.chico.nombre} ${datos.chico.apellido}`}</Text>
          <View>
            {[
              ['Número de socio', String(datos.chico.numero_socio)],
              ['DNI', datos.chico.dni],
              ['Fecha de nacimiento', fechaCorta(datos.chico.fecha_nacimiento)],
              ['Categoría', datos.chico.categorias?.nombre ?? '-'],
              ['Tipo de cuota', datos.chico.tipos_cuota ? `${datos.chico.tipos_cuota.nombre} ${formatearMonto(datos.chico.tipos_cuota.monto)}` : '-'],
              ['Estado', estados[datos.chico.estado]],
            ].map(([etiqueta, valor]) => (
              <View key={etiqueta} style={styles.dato}>
                <Text style={styles.etiqueta}>{etiqueta}</Text>
                <Text style={styles.texto}>{valor}</Text>
              </View>
            ))}
          </View>

          <Text accessibilityRole="header" style={styles.subtitulo}>
            Lo que debe
          </Text>
          <Deuda chicoId={datos.chico.id} cargos={datos.cargos} alTerminar={recargar} puedePerdonar />

          <Text accessibilityRole="header" style={styles.subtitulo}>
            Adultos
          </Text>
          {datos.adultos.length === 0 ? <Text style={styles.texto}>Todavía no hay adultos vinculados.</Text> : null}
          {datos.adultos.map((a) => {
            const clave = `resp-${a.adulto_id}`;
            return (
              <View key={a.adulto_id} style={styles.adulto}>
                <Text style={styles.nombre}>{a.nombre}</Text>
                <Text style={styles.texto}>{`${a.es_responsable ? 'Responsable. ' : ''}${a.estado === 'aprobado' ? 'Aprobado' : 'Pendiente'}`}</Text>
                {a.estado === 'pendiente' && a.datos_coinciden === false ? <MarcaDatos /> : null}
                <Aviso texto={accion.errores[clave]} />
                {a.estado === 'aprobado' && !a.es_responsable && datos.chico.estado !== 'baja' ? (
                  <View style={styles.botones}>
                    <Confirmar
                      texto="Hacer responsable"
                      etiqueta={`Hacer responsable a ${a.nombre}`}
                      cargando={accion.haciendo === clave}
                      deshabilitado={ocupado}
                      alConfirmar={() => accion.ejecutar(clave, () => supabase.rpc('cambiar_responsable', { p_chico: datos.chico.id, p_adulto: a.adulto_id }))}
                    />
                  </View>
                ) : null}
              </View>
            );
          })}

          {datos.chico.estado !== 'baja' ? (
            <>
              <Text accessibilityRole="header" style={styles.subtitulo}>
                Cambiar tipo de cuota
              </Text>
              <Opciones
                etiqueta="Cuota"
                opciones={datos.tipos.map((t) => ({ id: t.id, texto: t.nombre }))}
                valor={tipo ?? datos.chico.tipo_cuota_id}
                alElegir={setTipo}
              />
              <Aviso texto={falta ? 'Elegí un tipo de cuota.' : accion.errores.tipo} />
              <View style={styles.botones}>
                <Boton
                  texto="Cambiar tipo de cuota"
                  cargando={accion.haciendo === 'tipo'}
                  deshabilitado={ocupado}
                  onPress={() => {
                    if (tipo == null) return setFalta(true);
                    setFalta(false);
                    accion.ejecutar('tipo', () => supabase.rpc('asignar_tipo_cuota', { p_chico: datos.chico.id, p_tipo: tipo }));
                  }}
                />
              </View>
              <Aviso texto={accion.errores.baja} />
              <View style={styles.botones}>
                <Confirmar
                  texto="Dar de baja"
                  etiqueta={`Dar de baja a ${datos.chico.nombre} ${datos.chico.apellido}`}
                  cargando={accion.haciendo === 'baja'}
                  deshabilitado={ocupado}
                  alConfirmar={() => accion.ejecutar('baja', () => supabase.rpc('dar_de_baja', { p_chico: datos.chico.id }))}
                />
              </View>
            </>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { gap: 16 },
  volver: { alignSelf: 'flex-start' },
  titulo: { fontFamily: letra.extra, fontSize: 28, color: colores.verdeNoche },
  subtitulo: { fontFamily: letra.extra, fontSize: 20, color: colores.verdeNoche, marginTop: 8 },
  dato: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colores.linea },
  etiqueta: { width: 200, fontFamily: letra.negrita, fontSize: 16, color: colores.verdeNoche },
  texto: { fontFamily: letra.normal, fontSize: 16, color: colores.verdeNoche },
  adulto: { gap: 8, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colores.linea },
  nombre: { fontFamily: letra.negrita, fontSize: 17, color: colores.verdeNoche },
  botones: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
});
