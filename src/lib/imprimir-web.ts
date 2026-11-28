// Abre el reporte en otra pestaña y pide imprimir (o guardar en PDF). false si el navegador bloqueó la pestaña.
export function imprimir(html: string): boolean {
  const ventana = window.open('', '_blank');
  if (!ventana) return false;
  ventana.document.write(html);
  ventana.document.close();
  ventana.focus();
  ventana.print();
  return true;
}
