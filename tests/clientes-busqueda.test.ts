import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dniDeCuit, mismoNombre, normalizar, palabrasDeBusqueda } from '../lib/clientes/nombres.ts';

test('las palabras se separan sin importar orden, comas ni acentos', () => {
  assert.deepEqual(palabrasDeBusqueda('Pérez, Juan'), ['perez', 'juan']);
  assert.deepEqual(palabrasDeBusqueda('  NÚÑEZ   maría '), ['nunez', 'maria']);
  assert.equal(normalizar('Gómez Ñandú'), 'gomez nandu');
});

test('mismo nombre en otro orden', () => {
  assert.ok(mismoNombre('Juan Pérez', 'perez juan'));
  assert.ok(mismoNombre('PEREZ, JUAN', 'Juan Perez'));
  assert.ok(!mismoNombre('Juan Pérez', 'Juan Pérez Gómez'));
});

test('DNI dentro del CUIT de una persona', () => {
  assert.equal(dniDeCuit('20123456789'), '12345678');
  assert.equal(dniDeCuit('27056789012'), '5678901');
  assert.equal(dniDeCuit('30712345678'), null); // empresa
});
