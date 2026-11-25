// $ 12.345,00 (es-AR). A mano: no depende de que el dispositivo traiga los datos de idioma.
export function formatearMonto(n: number): string {
  const [entero, decimales] = n.toFixed(2).split('.');
  return `$ ${entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${decimales}`;
}
