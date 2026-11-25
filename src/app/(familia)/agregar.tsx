import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Boton } from '@/components/Boton';
import { Campo } from '@/components/Campo';
import { Encabezado } from '@/components/Encabezado';
import { Enlace } from '@/components/Enlace';
import { Pantalla } from '@/components/Pantalla';
import { mensajeDeError } from '@/lib/errores';
import { armarFecha, limpiarDni } from '@/lib/formulario-chico';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

export default function Agregar() {
  const [dni, setDni] = useState('');
  const [nombre, setNombre] = useState('');
  const [apellido, setApellido] = useState('');
  const [dia, setDia] = useState('');
  const [mes, setMes] = useState('');
  const [anio, setAnio] = useState('');
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [listo, setListo] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const enCurso = useRef(false);

  async function agregar() {
    if (enCurso.current) return;
    setMensaje(null);
    const dniLimpio = limpiarDni(dni);
    const fecha = armarFecha(dia, mes, anio);
    const problema = !/^\d{7,8}$/.test(dniLimpio)
      ? 'El DNI tiene que tener 7 u 8 números, sin puntos.'
      : !nombre.trim() || !apellido.trim()
        ? 'Completá el nombre y el apellido.'
        : !fecha
          ? 'Revisá la fecha de nacimiento.'
          : null;
    if (problema) {
      setMensaje(problema);
      return;
    }
    enCurso.current = true;
    setCargando(true);
    try {
      const { data, error } = await supabase.rpc('cargar_chico', {
        p_dni: dniLimpio,
        p_nombre: nombre.trim(),
        p_apellido: apellido.trim(),
        p_fecha_nacimiento: fecha,
      });
      if (error) setMensaje(mensajeDeError(error));
      else setListo(data?.estado === 'aprobado' ? 'Listo, ya está en tu cuenta.' : 'Lo cargamos. La comisión lo revisa y te avisamos.');
    } catch {
      setMensaje(mensajeDeError(null));
    } finally {
      enCurso.current = false;
      setCargando(false);
    }
  }

  if (listo) {
    return (
      <Pantalla>
        <Encabezado titulo="Agregar chico" />
        <Text accessibilityRole="alert" style={styles.mensaje}>
          {listo}
        </Text>
        <Boton texto="Volver al inicio" onPress={() => router.replace('/(familia)')} />
      </Pantalla>
    );
  }

  return (
    <Pantalla>
      <Encabezado titulo="Agregar chico" />
      <Campo etiqueta="DNI" valor={dni} alCambiar={setDni} tipo="numero" />
      <Campo etiqueta="Nombre" valor={nombre} alCambiar={setNombre} />
      <Campo etiqueta="Apellido" valor={apellido} alCambiar={setApellido} />
      <Text style={styles.mensaje}>Fecha de nacimiento</Text>
      <View style={styles.fecha}>
        <View style={styles.dato}>
          <Campo etiqueta="Día de nacimiento" valor={dia} alCambiar={setDia} tipo="numero" />
        </View>
        <View style={styles.dato}>
          <Campo etiqueta="Mes de nacimiento" valor={mes} alCambiar={setMes} tipo="numero" />
        </View>
        <View style={styles.anio}>
          <Campo etiqueta="Año de nacimiento" valor={anio} alCambiar={setAnio} tipo="numero" />
        </View>
      </View>
      {mensaje ? (
        <Text accessibilityRole="alert" style={styles.mensaje}>
          {mensaje}
        </Text>
      ) : null}
      <Boton texto="Agregar chico" onPress={agregar} cargando={cargando} />
      <Enlace texto="Volver" onPress={() => router.replace('/(familia)')} />
    </Pantalla>
  );
}

const styles = StyleSheet.create({
  mensaje: { fontFamily: letra.negrita, fontSize: 15, color: colores.verdeNoche },
  fecha: { flexDirection: 'row', gap: 12 },
  dato: { flex: 1 },
  anio: { flex: 1.6 },
});
