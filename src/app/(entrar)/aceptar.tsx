import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { Boton } from '@/components/Boton';
import { Enlace } from '@/components/Enlace';
import { Encabezado } from '@/components/Encabezado';
import { Pantalla } from '@/components/Pantalla';
import { mensajeDeError } from '@/lib/errores';
import { useSesion } from '@/lib/sesion';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

export default function Aceptar() {
  const { refrescar, salir } = useSesion();
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  async function aceptar() {
    setCargando(true);
    setMensaje(null);
    const { error } = await supabase.rpc('aceptar_reglamento');
    if (error) {
      setMensaje(mensajeDeError(error));
      setCargando(false);
      return;
    }
    await refrescar();
    router.replace('/');
  }

  return (
    <Pantalla>
      <Encabezado titulo="Antes de seguir" />
      <Text style={styles.texto}>Para usar la app tenés que aceptar el reglamento del club y el aviso de uso de datos.</Text>
      <Enlace texto="Leer el reglamento y el aviso de uso de datos" href="/(entrar)/reglamento" />
      {mensaje ? (
        <Text accessibilityRole="alert" style={styles.mensaje}>
          {mensaje}
        </Text>
      ) : null}
      <Boton texto="Acepto el reglamento y el aviso de uso de datos" onPress={aceptar} cargando={cargando} />
      <Boton texto="Cerrar sesión" variante="secundario" onPress={salir} />
    </Pantalla>
  );
}

const styles = StyleSheet.create({
  texto: { fontFamily: letra.normal, fontSize: 16, color: colores.verdeNoche },
  mensaje: { fontFamily: letra.negrita, fontSize: 15, color: colores.verdeNoche },
});
