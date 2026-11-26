import { filtrarPadron } from './padron';

const filas = [
  { numero_socio: 7, apellido: 'Pérez', nombre: 'Íñigo' },
  { numero_socio: 12, apellido: 'Gómez', nombre: 'Ana' },
];

it('sin texto devuelve todo', () => {
  expect(filtrarPadron(filas, '  ')).toHaveLength(2);
});

it('filtra por apellido o nombre sin importar tildes ni mayúsculas', () => {
  expect(filtrarPadron(filas, 'PEREZ')).toEqual([filas[0]]);
  expect(filtrarPadron(filas, 'inigo')).toEqual([filas[0]]);
  expect(filtrarPadron(filas, 'gomez')).toEqual([filas[1]]);
});

it('filtra por número de socio', () => {
  expect(filtrarPadron(filas, '12')).toEqual([filas[1]]);
});

it('sin coincidencias devuelve vacío', () => {
  expect(filtrarPadron(filas, 'zzz')).toEqual([]);
});

const mas = [
  { numero_socio: 101, apellido: 'Díaz', nombre: 'Luz' },
  { numero_socio: 112, apellido: 'Gómez', nombre: 'Ana María' },
  { numero_socio: 5, apellido: 'Gómez', nombre: 'Beto' },
];

it('cada palabra tiene que coincidir, en cualquier orden', () => {
  expect(filtrarPadron(mas, 'Ana Gómez')).toEqual([mas[1]]);
  expect(filtrarPadron(mas, 'gomez ana')).toEqual([mas[1]]);
  expect(filtrarPadron(mas, 'gomez  luz')).toEqual([]);
});

it('el número de socio coincide por el principio', () => {
  expect(filtrarPadron(mas, '1')).toEqual([mas[0], mas[1]]);
  expect(filtrarPadron(mas, '11')).toEqual([mas[1]]);
  expect(filtrarPadron(mas, '12')).toEqual([]);
});
