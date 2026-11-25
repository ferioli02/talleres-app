import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Boton } from '@/components/Boton';
import { Campo } from '@/components/Campo';
import { Encabezado } from '@/components/Encabezado';
import { Enlace } from '@/components/Enlace';
import { Pantalla } from '@/components/Pantalla';
import { mensajeDeError } from '@/lib/errores';
import { useSesion } from '@/lib/sesion';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

const TEXTO_CASILLA = 'Acepto el reglamento del club y el aviso de uso de datos';

export default function Registro() {
  const { refrescar } = useSesion();
  const [nombre, setNombre] = useState('');
  const [mail, setMail] = useState('');
  const [clave, setClave] = useState('');
  const [acepta, setAcepta] = useState(false);
  const [errorNombre, setErrorNombre] = useState<string | undefined>();
  const [errorClave, setErrorClave] = useState<string | undefined>();
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);

  async function crear() {
    setMensaje(null);
    setErrorNombre(undefined);
    setErrorClave(undefined);
    const nombreLimpio = nombre.trim();
    if (!nombreLimpio) {
      setErrorNombre('Escribí tu nombre.');
      return;
    }
    if (clave.length < 8) {
      setErrorClave('La contraseña tiene que tener al menos 8 caracteres.');
      return;
    }
    if (!acepta) {
      setMensaje('Tenés que aceptar el reglamento y el aviso de uso de datos.');
      return;
    }
    setCargando(true);
    const { data, error } = await supabase.auth.signUp({
      email: mail.trim(),
      password: clave,
      options: { data: { nombre: nombreLimpio } },
    });
    if (error) {
      setMensaje(mensajeDeError(error));
      setCargando(false);
      return;
    }
    if (!data.session) {
      setConfirmar(true);
      return;
    }
    // Si esto falla, la pantalla de aceptar el reglamento sale al entrar.
    await supabase.rpc('aceptar_reglamento');
    await refrescar();
    router.replace('/');
  }

  if (confirmar) {
    return (
      <Pantalla>
        <Encabezado titulo="Crear cuenta" />
        <Text accessibilityRole="alert" style={styles.mensaje}>
          Te mandamos un mail para confirmar tu cuenta.
        </Text>
        <Enlace texto="Volver a entrar" href="/(entrar)/entrar" />
      </Pantalla>
    );
  }

  return (
    <Pantalla>
      <Encabezado titulo="Crear cuenta" />
      <Campo etiqueta="Nombre y apellido" valor={nombre} alCambiar={setNombre} error={errorNombre} />
      <Campo etiqueta="Mail" valor={mail} alCambiar={setMail} tipo="mail" />
      <Campo etiqueta="Contraseña" valor={clave} alCambiar={setClave} tipo="clave" error={errorClave} />
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={TEXTO_CASILLA}
        accessibilityState={{ checked: acepta }}
        onPress={() => setAcepta(!acepta)}
        style={styles.casilla}
      >
        <View style={[styles.cuadro, acepta && styles.cuadroMarcado]}>
          {acepta ? <Text style={styles.tilde}>✓</Text> : null}
        </View>
        <Text style={styles.textoCasilla}>{TEXTO_CASILLA}</Text>
      </Pressable>
      <Enlace texto="Leer el reglamento y el aviso de uso de datos" href="/(entrar)/reglamento" />
      {mensaje ? (
        <Text accessibilityRole="alert" style={styles.mensaje}>
          {mensaje}
        </Text>
      ) : null}
      <Boton texto="Crear cuenta" onPress={crear} cargando={cargando} />
      <Enlace texto="Ya tengo cuenta" href="/(entrar)/entrar" />
    </Pantalla>
  );
}

const styles = StyleSheet.create({
  casilla: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  cuadro: {
    width: 24,
    height: 24,
    borderWidth: 2,
    borderColor: colores.verde,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cuadroMarcado: { backgroundColor: colores.verde },
  tilde: { color: colores.blanco, fontFamily: letra.negrita, fontSize: 16 },
  textoCasilla: { flex: 1, fontFamily: letra.normal, fontSize: 15, color: colores.verdeNoche },
  mensaje: { fontFamily: letra.negrita, fontSize: 15, color: colores.verdeNoche },
});
