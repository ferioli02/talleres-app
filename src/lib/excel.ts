import { estados, type EstadoChico } from './chicos';

export const SOLO_EN_COMPU = 'Importar y exportar el padrón se hace desde la compu.';

// Una fila en el formato que espera importar_padron.
export type FilaPadron = {
  dni: string;
  apellido: string;
  nombre: string;
  fecha_nacimiento: string;
  categoria: string;
  tipo_cuota: string;
  numero_socio: string;
};

// Una celda que empieza con = + - @ se abre como fórmula en Excel: se le antepone una comilla.
export function neutralizar(valor: string): string {
  return /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
}

function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

const columnas: { titulo: string; clave: keyof FilaPadron; obligatoria: boolean }[] = [
  { titulo: 'DNI', clave: 'dni', obligatoria: true },
  { titulo: 'Apellido', clave: 'apellido', obligatoria: true },
  { titulo: 'Nombre', clave: 'nombre', obligatoria: true },
  { titulo: 'Fecha de nacimiento', clave: 'fecha_nacimiento', obligatoria: true },
  { titulo: 'Categoría', clave: 'categoria', obligatoria: false },
  { titulo: 'Tipo de cuota', clave: 'tipo_cuota', obligatoria: false },
  { titulo: 'Número de socio', clave: 'numero_socio', obligatoria: false },
];

const DIA = 86400000;
const MAXIMO_FILAS = 2000;
export const MAXIMO_BYTES = 2 * 1024 * 1024;

function iso(fecha: Date): string {
  return fecha.toISOString().slice(0, 10);
}

function fechaATexto(celda: unknown): string {
  if (celda instanceof Date) return iso(celda);
  if (typeof celda === 'number') return iso(new Date((celda - 25569) * DIA));
  const texto = String(celda ?? '').trim();
  const dma = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(texto);
  return dma ? `${dma[3]}-${dma[2].padStart(2, '0')}-${dma[1].padStart(2, '0')}` : texto;
}

// La exportación antepone una comilla a lo que parece fórmula: al volver a importar se saca.
function aTexto(celda: unknown): string {
  return celda == null ? '' : String(celda).trim().replace(/^'(?=[=+\-@\t\r])/, '');
}

const vacia = (fila: unknown[]) => fila.every((c) => aTexto(c) === '');

// La primera fila son los encabezados. Las filas vacías del final se descartan; las del medio quedan
// para que el número de fila que informa la base coincida con el del Excel.
export function filasDesdeExcel(filas: unknown[][]): { filas: FilaPadron[]; errores: string[] } {
  const encabezado = (filas[0] ?? []).map((c) => normalizar(aTexto(c)));
  const posiciones = columnas.map((c) => encabezado.indexOf(normalizar(c.titulo)));
  const errores = columnas.filter((c, i) => c.obligatoria && posiciones[i] < 0).map((c) => `Falta la columna ${c.titulo}.`);
  if (errores.length > 0) return { filas: [], errores };

  const datos = filas.slice(1);
  while (datos.length > 0 && vacia(datos[datos.length - 1])) datos.pop();
  if (datos.length === 0) return { filas: [], errores: ['El archivo no tiene filas.'] };
  if (datos.length > MAXIMO_FILAS) return { filas: [], errores: [`El archivo tiene más de ${MAXIMO_FILAS} filas. Dividilo en partes.`] };
  return {
    errores: [],
    filas: datos.map((fila) => {
      const resultado = {} as FilaPadron;
      columnas.forEach((c, i) => {
        const celda = posiciones[i] < 0 ? '' : fila[posiciones[i]];
        resultado[c.clave] =
          c.clave === 'fecha_nacimiento' ? fechaATexto(celda) : c.clave === 'dni' ? aTexto(celda).replace(/[.\s]/g, '') : aTexto(celda);
      });
      return resultado;
    }),
  };
}

const MAXIMO_ERRORES = 50;

// La base cuenta las filas de datos desde 1; en el Excel la 1 es el encabezado.
export function mensajesDeErrores(errores: { fila: number; motivo: string }[]): string[] {
  const mensajes = errores.slice(0, MAXIMO_ERRORES).map((e) => `Fila ${e.fila + 1}: ${e.motivo}`);
  if (errores.length > MAXIMO_ERRORES) mensajes.push(`y ${errores.length - MAXIMO_ERRORES} más`);
  return mensajes;
}

export type ChicoExportado = {
  numero_socio: number;
  dni: string;
  apellido: string;
  nombre: string;
  fecha_nacimiento: string;
  categoria: string | null;
  tipo_cuota: string | null;
  estado: EstadoChico;
};

const titulos = ['Número de socio', 'DNI', 'Apellido', 'Nombre', 'Fecha de nacimiento', 'Categoría', 'Tipo de cuota', 'Estado'];

// Filas listas para write-excel-file: encabezados en negrita, todo el texto neutralizado, fechas reales.
export function filasParaExcel(chicos: ChicoExportado[]) {
  const texto = (v: string | null) => ({ value: neutralizar(v ?? ''), type: String });
  return [
    titulos.map((t) => ({ value: t, fontWeight: 'bold' as const })),
    ...chicos.map((c) => [
      { value: c.numero_socio, type: Number },
      texto(c.dni),
      texto(c.apellido),
      texto(c.nombre),
      { value: new Date(`${c.fecha_nacimiento}T00:00:00Z`), type: Date, format: 'yyyy-mm-dd' },
      texto(c.categoria),
      texto(c.tipo_cuota),
      texto(estados[c.estado]),
    ]),
  ];
}

export function nombreArchivo(hoy: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `padron-talleres-${hoy.getFullYear()}-${p(hoy.getMonth() + 1)}-${p(hoy.getDate())}.xlsx`;
}
