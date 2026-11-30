import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ESTADOS_SERVICIO, estaEntregada, estadoActual, infoEstado, nombresDe, transicionesDe } from '../lib/servicio/estados.ts';

test('servicio técnico tiene cinco estados', () => {
  assert.deepEqual(ESTADOS_SERVICIO.map((e) => e.etiqueta), ['Pendiente', 'Aceptado', 'Terminado', 'No aceptado', 'Cancelado']);
});

test('los estados de antes se leen con los nombres de ahora', () => {
  assert.equal(estadoActual('COTIZADO'), 'PENDIENTE');
  assert.equal(estadoActual('EN_REPARACION'), 'ACEPTADO');
  assert.equal(estadoActual('SIN_REPARACION'), 'TERMINADO');
  assert.equal(infoEstado('LISTO').etiqueta, 'Terminado');
  assert.deepEqual(nombresDe('PENDIENTE'), ['PENDIENTE', 'RECIBIDO', 'COTIZADO']);
});

test('transiciones: pendiente → aceptado → terminado; una orden entregada no cambia', () => {
  assert.deepEqual(transicionesDe('PENDIENTE'), ['ACEPTADO', 'NO_ACEPTADO', 'CANCELADO']);
  assert.ok(transicionesDe('ACEPTADO').includes('TERMINADO'));
  assert.deepEqual(transicionesDe('TERMINADO', true), []);
  assert.equal(estaEntregada({ entregadoAt: null, ventaId: 'v1' }), true);
  assert.equal(estaEntregada({ entregadoAt: null, ventaId: null, estado: 'TERMINADO' }), false);
});
