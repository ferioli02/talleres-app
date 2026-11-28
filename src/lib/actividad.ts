import { formatearMonto } from './formato';
import { nombrePeriodo } from './meses';

export type Detalle = Record<string, unknown>;

const texto = (v: unknown) => (typeof v === 'string' ? v : '');
const numero = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0);
const monto = (v: unknown) => formatearMonto(numero(v));
// El nombre del socio lo agrega la base cuando el registro tiene un chico.
const de = (d: Detalle) => (texto(d.chico) ? ` de ${texto(d.chico)}` : '');
const a = (d: Detalle) => (texto(d.chico) ? texto(d.chico) : 'un socio');
const cantidad = (n: unknown, uno: string, varios: string) => `${numero(n)} ${numero(n) === 1 ? uno : varios}`;
const periodo = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(texto(v)) ? nombrePeriodo(texto(v)) : '');
const datos: Record<string, string> = {
  cobertura_medica: 'la cobertura médica',
  telefono_cobertura: 'el teléfono de la cobertura',
  contacto_seguro: 'el contacto del seguro',
  whatsapp_club: 'el WhatsApp del club',
};

// Cada tipo: cómo se llama en el filtro y la línea que se lee en la tabla. Todo es texto: nada se muestra como HTML.
const tipos: Record<string, { nombre: string; linea: (d: Detalle) => string }> = {
  cobro_efectivo: { nombre: 'Cobros en efectivo', linea: (d) => `Cobró ${Array.isArray(d.conceptos) ? d.conceptos.join(', ') : 'cuotas'}${de(d)} · ${monto(d.total)}` },
  deuda_perdonada: { nombre: 'Deudas perdonadas', linea: (d) => `Perdonó ${cantidad(Array.isArray(d.cargos) ? d.cargos.length : 0, 'cargo', 'cargos')} · ${monto(d.total)}. Motivo: ${texto(d.motivo)}` },
  mes_habilitado: { nombre: 'Meses habilitados', linea: (d) => `Habilitó ${periodo(d.periodo)} · ${cantidad(d.cargos_creados, 'cargo', 'cargos')}` },
  extra_agregado: { nombre: 'Extras agregados', linea: (d) => `Agregó el extra ${texto(d.concepto)} a ${periodo(d.periodo)} · ${monto(d.monto)} · ${cantidad(d.cargos_creados, 'cargo', 'cargos')}` },
  pago_iniciado: { nombre: 'Pagos iniciados', linea: (d) => `Empezó a pagar con Mercado Pago${de(d)} · ${monto(d.total)}` },
  pago_mp_acreditado: { nombre: 'Pagos de Mercado Pago', linea: (d) => `Mercado Pago acreditó un pago${de(d)} · ${monto(d.total)}` },
  pago_para_devolver: { nombre: 'Pagos para devolver', linea: (d) => `Pago para devolver${de(d)} · ${monto(d.total)}: los cargos ya estaban pagados` },
  pago_monto_distinto: { nombre: 'Pagos con otro monto', linea: (d) => `Pago para devolver por monto distinto · cobró ${monto(d.monto)}, esperaba ${monto(d.total)}` },
  pago_mp_devuelto: { nombre: 'Pagos devueltos', linea: (d) => `Mercado Pago devolvió un pago${de(d)} · ${monto(d.total)}` },
  chico_cargado: { nombre: 'Chicos cargados', linea: (d) => `Se cargó a ${a(d)}` },
  chico_aprobado: { nombre: 'Chicos aprobados', linea: (d) => `Aprobó a ${a(d)}` },
  chico_baja: { nombre: 'Bajas', linea: (d) => `Dio de baja a ${a(d)}` },
  adulto_aprobado: { nombre: 'Adultos aprobados', linea: (d) => `Aprobó a un adulto${de(d)}` },
  adulto_rechazado: { nombre: 'Adultos rechazados', linea: (d) => `Rechazó a un adulto${de(d)}` },
  responsable_cambiado: { nombre: 'Responsables cambiados', linea: (d) => `Cambió el responsable${de(d)}` },
  responsable_reasignado: { nombre: 'Responsables reasignados', linea: (d) => `Se reasignó el responsable${de(d)}` },
  padron_importado: { nombre: 'Padrones importados', linea: (d) => `Importó el padrón · ${cantidad(d.nuevos, 'nuevo', 'nuevos')}, ${cantidad(d.actualizados, 'actualizado', 'actualizados')}, ${cantidad(d.errores, 'error', 'errores')}` },
  padron_exportado: { nombre: 'Padrones exportados', linea: (d) => `Exportó el padrón${d.dni_completo ? ' con DNI completo' : ''}` },
  tipo_cuota_guardado: { nombre: 'Tipos de cuota', linea: (d) => `Guardó un tipo de cuota · de ${monto(d.monto_anterior)} a ${monto(d.monto_nuevo)}` },
  tipo_cuota_asignado: { nombre: 'Tipos de cuota asignados', linea: (d) => `Cambió el tipo de cuota${de(d)}` },
  categoria_guardada: { nombre: 'Categorías', linea: () => 'Guardó una categoría' },
  reglamento_aceptado: { nombre: 'Reglamento aceptado', linea: () => 'Aceptó el reglamento' },
  reglamento_publicado: { nombre: 'Reglamento publicado', linea: (d) => `Publicó la versión ${numero(d.version)} del reglamento` },
  dato_club_guardado: { nombre: 'Datos del club', linea: (d) => `${d.borrado ? 'Borró' : 'Cambió'} ${datos[texto(d.clave)] ?? 'un dato del club'}` },
  rol_asignado: { nombre: 'Roles asignados', linea: (d) => `Le dio el rol ${texto(d.rol)} a un usuario` },
  rol_quitado: { nombre: 'Roles quitados', linea: (d) => `Le sacó el rol ${texto(d.rol)} a un usuario` },
  usuario_bloqueado: { nombre: 'Usuarios bloqueados', linea: () => 'Bloqueó a un usuario' },
  usuario_desbloqueado: { nombre: 'Usuarios desbloqueados', linea: () => 'Desbloqueó a un usuario' },
};

const comoTexto = (tipo: string) => tipo.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

export const nombreTipo = (tipo: string) => tipos[tipo]?.nombre ?? comoTexto(tipo);
export const lineaActividad = (tipo: string, detalle: Detalle) => tipos[tipo]?.linea(detalle ?? {}) ?? comoTexto(tipo);
