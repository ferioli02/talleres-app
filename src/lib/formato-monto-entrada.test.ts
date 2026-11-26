import { leerMonto } from './formato-monto-entrada';

it.each([
  ['15000', 15000],
  ['15.000', 15000],
  ['15000,50', 15000.5],
  ['15.000,50', 15000.5],
  ['$ 1.234.567,8', 1234567.8],
  ['15.5', 15.5],
  [' 0 ', 0],
])('lee "%s" como %s', (texto, esperado) => {
  expect(leerMonto(texto)).toBe(esperado);
});

it.each(['', 'abc', '-5', '12,345', '1,2,3', '1..000', '15.000.5'])('rechaza "%s"', (texto) => {
  expect(leerMonto(texto)).toBeNull();
});
