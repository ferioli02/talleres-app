import { readSheet } from 'read-excel-file/browser';
import writeXlsxFile, { type SheetData } from 'write-excel-file/browser';

export const leerExcel = (archivo: File) => readSheet(archivo);

const anchosPadron = [16, 12, 22, 22, 20, 14, 18, 14];

export const descargarExcel = (filas: SheetData, nombre: string, anchos = anchosPadron) =>
  writeXlsxFile(filas, { columns: anchos.map((width) => ({ width })) }).toFile(nombre);
