import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enRojo, ordenarVariantes, precioMadre, stockTotal, masBarataConStock } from '../lib/stock/variantes.ts';

const v = (id: string, precioVenta: number, stockActual: number, varianteTipo: string | null = 'Original', soloCatalogo = false) =>
  ({ id, precioVenta, stockActual, varianteTipo, soloCatalogo });

test('enRojo: sin stock, stock negativo o solo de catálogo', () => {
  assert.equal(enRojo({ stockActual: 3 }), false);
  assert.equal(enRojo({ stockActual: 0 }), true);
  assert.equal(enRojo({ stockActual: -1 }), true);
  assert.equal(enRojo({ stockActual: 5, soloCatalogo: true }), true);
  assert.equal(enRojo({ stockActual: '2.500' }), false);
});

test('ordenarVariantes: dentro de cada tipo, la más barata con stock va primero y se marca', () => {
  const r = ordenarVariantes([v('cara', 1500, 4), v('barata', 1000, 2), v('masBarataSinStock', 800, 0)]);
  assert.deepEqual(r.map((x) => [x.id, x.venderPrimero, x.rojo]), [
    ['barata', true, false],
    ['cara', false, false],
    ['masBarataSinStock', false, true],
  ]);
});

test('ordenarVariantes: no mezcla tipos (cada tipo tiene su "vender primero")', () => {
  const r = ordenarVariantes([v('gen', 500, 3, 'Genérico'), v('orig', 2000, 1, 'Original'), v('otro', 700, 1, null)]);
  assert.deepEqual(r.map((x) => [x.id, x.tipo, x.venderPrimero]), [
    ['orig', 'Original', true],
    ['gen', 'Genérico', true],
    ['otro', 'Sin tipo', true],
  ]);
});

test('ordenarVariantes: cuando la barata llega a 0, la siguiente pasa a ser la primera', () => {
  const r = ordenarVariantes([v('barata', 1000, 0), v('cara', 1500, 4)]);
  assert.equal(r[0].id, 'cara');
  assert.equal(r[0].venderPrimero, true);
  assert.equal(r[1].rojo, true);
});

test('masBarataConStock: avisa si hay una más barata del mismo tipo con stock', () => {
  const vs = [v('barata', 1000, 2), v('cara', 1500, 4), v('gen', 300, 9, 'Genérico')];
  assert.equal(masBarataConStock(vs, 'cara')?.id, 'barata');
  assert.equal(masBarataConStock(vs, 'barata'), null);
  assert.equal(masBarataConStock([v('barata', 1000, 0), v('cara', 1500, 4)], 'cara'), null);
});

test('precioMadre: la variante disponible más barata; si ninguna hay, la más barata "a pedido"', () => {
  assert.deepEqual(
    (({ variante, disponible }) => [variante.id, disponible])(precioMadre([v('a', 900, 0), v('b', 1200, 3), v('c', 1100, 1)])!),
    ['c', true]
  );
  assert.deepEqual(
    (({ variante, disponible }) => [variante.id, disponible])(precioMadre([v('a', 900, 0), v('b', 700, 0, 'Original', true)])!),
    ['b', false]
  );
  assert.equal(precioMadre([]), null);
});

test('stockTotal: suma lo que hay en Stock (sin negativos ni los de catálogo)', () => {
  assert.equal(stockTotal([v('a', 1, 2), v('b', 1, 1.5), v('c', 1, -1), v('d', 1, 9, 'Original', true)]), 3.5);
});
