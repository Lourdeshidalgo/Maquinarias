import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esPorPeso, etiquetaUnidad, unidadValida } from '../lib/unidades.ts';

test('etiquetas de las unidades de venta', () => {
  assert.equal(etiquetaUnidad('paquete'), 'Paquete');
  assert.equal(etiquetaUnidad('kg'), 'Kilogramo');
  assert.equal(etiquetaUnidad(null), 'Unidad');
  assert.equal(etiquetaUnidad('rollo'), 'rollo'); // una que no está en la lista se muestra tal cual
});

test('solo kg y g se venden por peso', () => {
  assert.ok(esPorPeso('kg') && esPorPeso('g'));
  assert.ok(!esPorPeso('litro') && !esPorPeso('paquete') && !esPorPeso('unidad'));
});

test('una unidad desconocida se guarda como "unidad"', () => {
  assert.equal(unidadValida('caja'), 'caja');
  assert.equal(unidadValida('cualquier cosa'), 'unidad');
  assert.equal(unidadValida(undefined), 'unidad');
});
