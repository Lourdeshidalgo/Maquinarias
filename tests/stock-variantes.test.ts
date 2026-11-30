import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anteriorConStock, enRojo, ordenarVariantes, precioMadre, stockTotal } from '../lib/stock/variantes.ts';

// createdAt: día del mes en que entró (1 = la más vieja)
const v = (id: string, precioVenta: number, stockActual: number, dia: number, varianteTipo: string | null = 'Original', soloCatalogo = false) =>
  ({ id, precioVenta, stockActual, varianteTipo, soloCatalogo, createdAt: new Date(2026, 10, dia) });

test('enRojo: sin stock, stock negativo o solo de catálogo', () => {
  assert.equal(enRojo({ stockActual: 3 }), false);
  assert.equal(enRojo({ stockActual: 0 }), true);
  assert.equal(enRojo({ stockActual: -1 }), true);
  assert.equal(enRojo({ stockActual: 5, soloCatalogo: true }), true);
  assert.equal(enRojo({ stockActual: '2.500' }), false);
});

test('ordenarVariantes: se vende primero la que está desde antes, aunque sea más cara', () => {
  const r = ordenarVariantes([v('nueva-barata', 1000, 2, 20), v('vieja-cara', 1500, 4, 3), v('sin-stock', 800, 0, 1)]);
  assert.deepEqual(r.map((x) => [x.id, x.venderPrimero, x.rojo]), [
    ['vieja-cara', true, false],
    ['nueva-barata', false, false],
    ['sin-stock', false, true],
  ]);
});

test('ordenarVariantes: una sola "Vender primero" por repuesto, aunque haya varios tipos', () => {
  const r = ordenarVariantes([v('gen', 500, 3, 10, 'Genérico'), v('orig', 2000, 1, 5, 'Original'), v('otro', 700, 1, 15, null)]);
  assert.deepEqual(r.map((x) => [x.id, x.tipo, x.venderPrimero]), [
    ['orig', 'Original', true],
    ['gen', 'Genérico', false],
    ['otro', 'Sin tipo', false],
  ]);
});

test('ordenarVariantes: cuando la más vieja llega a 0, la siguiente pasa a ser la primera', () => {
  const r = ordenarVariantes([v('vieja', 1000, 0, 1), v('nueva', 1500, 4, 9)]);
  assert.equal(r[0].id, 'nueva');
  assert.equal(r[0].venderPrimero, true);
  assert.equal(r[1].rojo, true);
});

test('anteriorConStock: avisa si se elige otra mientras la más vieja tiene stock', () => {
  const vs = [v('vieja', 1500, 2, 1), v('nueva', 1000, 4, 9, 'Genérico')];
  assert.equal(anteriorConStock(vs, 'nueva')?.id, 'vieja');
  assert.equal(anteriorConStock(vs, 'vieja'), null);
  assert.equal(anteriorConStock([v('vieja', 1500, 0, 1), v('nueva', 1000, 4, 9)], 'nueva'), null);
});

test('precioMadre: el de la que se vende primero; si ninguna hay, la más barata "a pedido"', () => {
  assert.deepEqual(
    (({ variante, disponible }) => [variante.id, disponible])(precioMadre([v('a', 900, 0, 1), v('b', 1200, 3, 2), v('c', 1100, 1, 5)])!),
    ['b', true]
  );
  assert.deepEqual(
    (({ variante, disponible }) => [variante.id, disponible])(precioMadre([v('a', 900, 0, 1), v('b', 700, 0, 2, 'Original', true)])!),
    ['b', false]
  );
  assert.equal(precioMadre([]), null);
});

test('stockTotal: suma lo que hay en Stock (sin negativos ni los de catálogo)', () => {
  assert.equal(stockTotal([v('a', 1, 2, 1), v('b', 1, 1.5, 1), v('c', 1, -1, 1), v('d', 1, 9, 1, 'Original', true)]), 3.5);
});
