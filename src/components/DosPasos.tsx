import { Image } from 'expo-image';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';

import { Boton } from '@/components/Boton';
import { Campo } from '@/components/Campo';
import { Encabezado } from '@/components/Encabezado';
import { Enlace } from '@/components/Enlace';
import { Pantalla } from '@/components/Pantalla';
import { agruparSecreto, qrComoUrl } from '@/lib/dos-pasos';
import { mensajeDeError } from '@/lib/errores';
import { useSesion } from '@/lib/sesion';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

type Estado =
  | { paso: 'cargando' }
  | { paso: 'error'; mensaje: string }
  | { paso: 'listo' }
  | { paso: 'codigo'; factorId: string }
  | { paso: 'activar'; factorId: string; qr: string; secreto: string };

// Lee el nivel de la sesión y, si falta, deja todo listo para pedir el código.
async function preparar(): Promise<Estado> {
  const nivel = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (nivel.error) return { paso: 'error', mensaje: mensajeDeError(null) };
  if (nivel.data.currentLevel === 'aal2') return { paso: 'listo' };

  const factores = await supabase.auth.mfa.listFactors();
  if (factores.error) return { paso: 'error', mensaje: mensajeDeError(null) };
  if (factores.data.totp.length > 0) return { paso: 'codigo', factorId: factores.data.totp[0].id };

  // Los que quedaron de una activación a medias se borran antes de empezar otra.
  for (const f of factores.data.all) {
    if (f.factor_type === 'totp' && f.status === 'unverified') {
      const { error } = await supabase.auth.mfa.unenroll({ factorId: f.id });
      if (error) return { paso: 'error', mensaje: mensajeDeError(null) };
    }
  }
  const alta = await supabase.auth.mfa.enroll({ factorType: 'totp', issuer: 'Talleres' });
  if (alta.error) return { paso: 'error', mensaje: mensajeDeError(null) };
  return { paso: 'activar', factorId: alta.data.id, qr: alta.data.totp.qr_code, secreto: alta.data.totp.secret };
}

// Muestra el contenido solo si la sesión entró con la verificación en dos pasos.
export function DosPasos({ children }: { children: ReactNode }) {
  const { salir } = useSesion();
  const [estado, setEstado] = useState<Estado>({ paso: 'cargando' });
  const [codigo, setCodigo] = useState('');
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const enCurso = useRef(false);
  const pedido = useRef(0);

  const cargar = useCallback(async () => {
    const mio = ++pedido.current;
    let nuevo: Estado;
    try {
      nuevo = await preparar();
    } catch {
      nuevo = { paso: 'error', mensaje: mensajeDeError(null) };
    }
    if (mio === pedido.current) setEstado(nuevo);
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  async function entrar(factorId: string) {
    if (enCurso.current) return;
    setMensaje(null);
    if (codigo.length !== 6) {
      setMensaje('El código tiene 6 números.');
      return;
    }
    enCurso.current = true;
    setCargando(true);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: codigo });
      if (error) {
        setMensaje(error.code === 'mfa_verification_failed' ? 'El código no es correcto. Probá de nuevo.' : mensajeDeError(null));
      } else {
        setCodigo('');
        await cargar();
      }
    } catch {
      setMensaje(mensajeDeError(null));
    } finally {
      enCurso.current = false;
      setCargando(false);
    }
  }

  if (estado.paso === 'listo') return children;

  return (
    <Pantalla>
      <Encabezado titulo="Verificación en dos pasos" />
      {estado.paso === 'cargando' ? (
        <ActivityIndicator accessibilityLabel="Cargando" color={colores.verde} />
      ) : estado.paso === 'error' ? (
        <>
          <Text accessibilityRole="alert" style={styles.texto}>
            {estado.mensaje}
          </Text>
          <Boton
            texto="Reintentar"
            variante="secundario"
            onPress={() => {
              setEstado({ paso: 'cargando' });
              cargar();
            }}
          />
        </>
      ) : (
        <>
          {estado.paso === 'activar' ? (
            <>
              <Text accessibilityRole="header" style={styles.titulo}>
                Activá la verificación en dos pasos
              </Text>
              <Text style={styles.texto}>Escaneá este código con Google Authenticator o Microsoft Authenticator.</Text>
              <Image source={{ uri: qrComoUrl(estado.qr) }} accessibilityLabel="Código QR para escanear" style={styles.qr} contentFit="contain" />
              <Text style={styles.texto}>Si ya lo escaneaste antes, borrá esa entrada de la app y escaneá este código.</Text>
              <Text selectable style={styles.texto}>{`Si no podés escanear, cargá este código: ${agruparSecreto(estado.secreto)}`}</Text>
              <Text style={styles.texto}>Después escribí el código de 6 números que te muestra la app.</Text>
            </>
          ) : (
            <Text accessibilityRole="header" style={styles.titulo}>
              Escribí el código de 6 números de tu app
            </Text>
          )}
          <Campo etiqueta="Código" valor={codigo} alCambiar={(v) => setCodigo(v.replace(/\D/g, '').slice(0, 6))} tipo="numero" />
          {mensaje ? (
            <Text accessibilityRole="alert" style={styles.mensaje}>
              {mensaje}
            </Text>
          ) : null}
          <Boton texto={estado.paso === 'activar' ? 'Activar' : 'Entrar'} onPress={() => entrar(estado.factorId)} cargando={cargando} />
        </>
      )}
      <Enlace texto="Cerrar sesión" onPress={salir} />
    </Pantalla>
  );
}

const styles = StyleSheet.create({
  titulo: { fontFamily: letra.extra, fontSize: 20, color: colores.verdeNoche },
  texto: { fontFamily: letra.normal, fontSize: 16, color: colores.verdeNoche },
  mensaje: { fontFamily: letra.negrita, fontSize: 15, color: colores.verdeNoche },
  qr: { width: 200, height: 200, alignSelf: 'center' },
});
