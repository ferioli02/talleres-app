import { readSheet } from 'read-excel-file/browser';
import writeXlsxFile from 'write-excel-file/browser';

import type { filasParaExcel } from './excel';

export const leerExcel = (archivo: File) => readSheet(archivo);

export const descargarExcel = (filas: ReturnType<typeof filasParaExcel>, nombre: string) =>
  writeXlsxFile(filas, { columns: [{ width: 16 }, { width: 12 }, { width: 22 }, { width: 22 }, { width: 20 }, { width: 14 }, { width: 18 }, { width: 14 }] }).toFile(nombre);
