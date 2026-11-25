import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Boton } from '@/components/Boton';
import { Campo } from '@/components/Campo';
import { Enlace } from '@/components/Enlace';
import { Pantalla } from '@/components/Pantalla';
import { mensajeDeError } from '@/lib/errores';
import { useSesion } from '@/lib/sesion';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

export default function Entrar() {
  const { refrescar } = useSesion();
  const [mail, setMail] = useState('');
  const [clave, setClave] = useState('');
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const yaEnvio = useRef(false);

  async function entrar() {
    setCargando(true);
    setMensaje(null);
    const { error } = await supabase.auth.signInWithPassword({ email: mail.trim(), password: clave });
    if (error) {
      setMensaje(mensajeDeError(error));
      setCargando(false);
      return;
    }
    await refrescar();
    router.replace('/');
  }

  async function olvide() {
    if (yaEnvio.current) return;
    if (!mail.trim()) {
      setMensaje('Escribí tu mail para mandarte el enlace.');
      return;
    }
    yaEnvio.current = true;
    setEnviando(true);
    const { error } = await supabase.auth.resetPasswordForEmail(mail.trim());
    yaEnvio.current = false;
    setEnviando(false);
    setMensaje(error ? mensajeDeError(error) : 'Te mandamos un mail para cambiar la contraseña.');
  }

  return (
    <Pantalla>
      <View style={styles.marca}>
        <Image source={require('../../../assets/images/escudo.png')} accessibilityLabel="Escudo de Talleres" style={styles.escudo} />
        <Text accessibilityRole="header" style={styles.nombre}>
          Talleres
        </Text>
      </View>
      <Campo etiqueta="Mail" valor={mail} alCambiar={setMail} tipo="mail" />
      <Campo etiqueta="Contraseña" valor={clave} alCambiar={setClave} tipo="clave" />
      {mensaje ? (
        <Text accessibilityRole="alert" style={styles.mensaje}>
          {mensaje}
        </Text>
      ) : null}
      <Boton texto="Entrar" onPress={entrar} cargando={cargando} />
      <Enlace texto="¿Olvidaste tu contraseña?" onPress={olvide} deshabilitado={enviando} />
      <Enlace texto="Crear cuenta" href="/(entrar)/registro" />
    </Pantalla>
  );
}

const styles = StyleSheet.create({
  marca: { alignItems: 'center', gap: 8, marginTop: 32, marginBottom: 16 },
  escudo: { width: 96, height: 96 },
  nombre: { fontFamily: letra.extra, fontSize: 32, color: colores.verdeNoche },
  mensaje: { fontFamily: letra.negrita, fontSize: 15, color: colores.verdeNoche },
});
