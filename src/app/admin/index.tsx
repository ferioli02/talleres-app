import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Boton } from '@/components/Boton';
import { Campo } from '@/components/Campo';
import { Encabezado } from '@/components/Encabezado';
import { Enlace } from '@/components/Enlace';
import { Pantalla } from '@/components/Pantalla';
import { mensajeDeError } from '@/lib/errores';
import type { Rol } from '@/lib/rutas';
import { useSesion } from '@/lib/sesion';
import { supabase } from '@/lib/supabase';
import { colores, letra } from '@/lib/tema';

type Usuario = { usuario_id: string; nombre: string | null; roles: Rol[]; bloqueado: boolean };

const ROLES: [Rol, string][] = [
  ['comision', 'Comisión'],
  ['store', 'Store'],
  ['profe', 'Profe'],
  ['admin', 'Administrador'],
];

type PropsCasilla = { texto: string; marcada: boolean; cargando: boolean; deshabilitada: boolean; onPress: () => void };

function Casilla({ texto, marcada, cargando, deshabilitada, onPress }: PropsCasilla) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={texto}
      accessibilityState={{ checked: marcada, busy: cargando, disabled: deshabilitada }}
      disabled={deshabilitada}
      onPress={onPress}
      style={styles.casilla}
    >
      <View style={styles.cuadro}>{marcada ? <Text style={styles.tilde}>✓</Text> : null}</View>
      <Text style={styles.texto}>{cargando ? `${texto} (guardando)` : texto}</Text>
    </Pressable>
  );
}

export default function Panel() {
  const { salir } = useSesion();
  const [mail, setMail] = useState('');
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [mailBuscado, setMailBuscado] = useState('');
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [errorCambio, setErrorCambio] = useState<string | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [enCambio, setEnCambio] = useState<Rol | 'bloqueo' | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const enCurso = useRef(false);
  const pedido = useRef(0);

  // Solo vale la última búsqueda.
  async function leer(p_email: string) {
    const mio = ++pedido.current;
    let resultado;
    try {
      resultado = await supabase.rpc('buscar_usuario', { p_email });
    } catch {
      resultado = { data: null, error: { message: '' } };
    }
    if (mio !== pedido.current) return;
    if (resultado.error) {
      setMensaje(mensajeDeError(resultado.error));
      return;
    }
    const encontrado = ((resultado.data ?? []) as Usuario[])[0] ?? null;
    setUsuario(encontrado);
    setMailBuscado(p_email);
    setConfirmando(false);
    if (!encontrado) setMensaje('No encontramos ninguna cuenta con ese mail.');
  }

  async function buscar() {
    const limpio = mail.trim();
    setMensaje(null);
    setErrorCambio(null);
    setUsuario(null);
    if (!limpio) {
      setMensaje('Escribí un mail para buscar.');
      return;
    }
    setBuscando(true);
    try {
      await leer(limpio);
    } finally {
      setBuscando(false);
    }
  }

  async function cambiar(que: Rol | 'bloqueo', llamada: () => PromiseLike<{ error: { message: string; code?: string } | null }>) {
    if (enCurso.current) return;
    enCurso.current = true;
    setEnCambio(que);
    setErrorCambio(null);
    try {
      const { error } = await llamada();
      if (error) setErrorCambio(mensajeDeError(error));
      else await leer(mailBuscado);
    } catch {
      setErrorCambio(mensajeDeError(null));
    } finally {
      enCurso.current = false;
      setEnCambio(null);
    }
  }

  function tocarRol(u: Usuario, rol: Rol) {
    const funcion = u.roles.includes(rol) ? 'quitar_rol' : 'asignar_rol';
    cambiar(rol, () => supabase.rpc(funcion, { p_usuario: u.usuario_id, p_rol: rol }));
  }

  function bloquear(u: Usuario) {
    cambiar('bloqueo', () => supabase.rpc('bloquear_usuario', { p_usuario: u.usuario_id, p_bloqueado: !u.bloqueado }));
  }

  return (
    <Pantalla>
      <Encabezado titulo="Administración" />
      <Campo etiqueta="Mail" valor={mail} alCambiar={setMail} tipo="mail" />
      <Boton texto="Buscar" onPress={buscar} cargando={buscando} deshabilitado={enCambio !== null} />
      {mensaje ? (
        <Text accessibilityRole="alert" style={styles.mensaje}>
          {mensaje}
        </Text>
      ) : null}
      {usuario ? (
        <View testID="resultado" style={styles.resultado}>
          <Text style={styles.nombre}>{usuario.nombre ?? 'Sin nombre cargado'}</Text>
          <Text style={styles.texto}>{usuario.bloqueado ? 'Cuenta bloqueada' : 'Cuenta activa'}</Text>
          <Text accessibilityRole="header" style={styles.subtitulo}>
            Roles
          </Text>
          {ROLES.map(([rol, texto]) => (
            <Casilla
              key={rol}
              texto={texto}
              marcada={usuario.roles.includes(rol)}
              cargando={enCambio === rol}
              deshabilitada={enCambio !== null}
              onPress={() => tocarRol(usuario, rol)}
            />
          ))}
          <View style={styles.separado}>
            {confirmando ? (
              <>
                <Text style={styles.mensaje}>
                  {`¿${usuario.bloqueado ? 'Desbloquear' : 'Bloquear'} la cuenta de ${usuario.nombre ?? 'esta persona'}?`}
                </Text>
                <View style={styles.fila}>
                  <Boton texto="Confirmar" onPress={() => bloquear(usuario)} cargando={enCambio === 'bloqueo'} />
                  <Boton texto="Cancelar" variante="secundario" onPress={() => setConfirmando(false)} deshabilitado={enCambio !== null} />
                </View>
              </>
            ) : (
              <Boton
                texto={usuario.bloqueado ? 'Desbloquear cuenta' : 'Bloquear cuenta'}
                variante="secundario"
                onPress={() => setConfirmando(true)}
              />
            )}
            {errorCambio ? (
              <Text accessibilityRole="alert" style={styles.mensaje}>
                {errorCambio}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}
      <View style={styles.separado}>
        <Enlace texto="Ir a la comisión" href="/comision" />
        <Enlace texto="Cerrar sesión" onPress={salir} />
      </View>
    </Pantalla>
  );
}

const styles = StyleSheet.create({
  resultado: { gap: 4, paddingTop: 16, borderTopWidth: 1, borderTopColor: colores.linea },
  nombre: { fontFamily: letra.extra, fontSize: 20, color: colores.verdeNoche },
  subtitulo: { fontFamily: letra.negrita, fontSize: 16, color: colores.verdeNoche, marginTop: 12 },
  texto: { fontFamily: letra.normal, fontSize: 16, color: colores.verdeNoche },
  mensaje: { fontFamily: letra.negrita, fontSize: 15, color: colores.verdeNoche },
  casilla: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
  cuadro: {
    width: 24,
    height: 24,
    borderWidth: 2,
    borderColor: colores.verde,
    borderRadius: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tilde: { fontFamily: letra.negrita, fontSize: 16, lineHeight: 18, color: colores.verde },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  separado: { gap: 8, paddingTop: 16, marginTop: 12, borderTopWidth: 1, borderTopColor: colores.linea },
});
