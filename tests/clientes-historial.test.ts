import { test } from 'node:test';
import assert from 'node:assert/strict';
import { armarHistorial, haceCuanto, type EntradaHistorial } from '../lib/clientes/historial.ts';

const hoy = new Date(2026, 10, 30, 15, 0);

test('haceCuanto: días, meses y años', () => {
  assert.equal(haceCuanto(new Date(2026, 10, 30, 9, 0), hoy), 'hoy');
  assert.equal(haceCuanto(new Date(2026, 10, 29), hoy), 'ayer');
  assert.equal(haceCuanto(new Date(2026, 10, 10), hoy), 'hace 20 días');
  assert.equal(haceCuanto(new Date(2026, 8, 15), hoy), 'hace 2 meses');
  assert.equal(haceCuanto(new Date(2025, 10, 30), hoy), 'hace 1 año');
  assert.equal(haceCuanto(new Date(2024, 7, 1), hoy), 'hace 2 años y 3 meses');
});

test('armarHistorial: compras y servicio juntos, del más nuevo al más viejo', () => {
  const e: EntradaHistorial[] = [
    { tipo: 'compra', id: 'v1', fecha: '2026-05-01T12:00:00Z', comprobante: 'Factura B 0001-00000010', formaPago: 'Efectivo', total: 1000, items: [], ordenServicio: null },
    { tipo: 'servicio', id: 'o1', fecha: '2026-09-10T12:00:00Z', numero: 7, equipo: 'Motosierra', estado: 'TERMINADO', entregada: true, total: 5000, items: [{ nombre: 'Bujía Torch', cantidad: 1 }] },
    { tipo: 'devolucion', id: 'v2', fecha: '2026-06-01T12:00:00Z', comprobante: 'Nota de Crédito B 0001-00000002', formaPago: 'Efectivo', total: 500, items: [], ordenServicio: null },
  ];
  assert.deepEqual(armarHistorial(e).map((x) => x.id), ['o1', 'v2', 'v1']);
});

test('textoEntrada permite buscar por producto, forma de pago y servicio', async () => {
  const { textoEntrada } = await import('../lib/clientes/historial.ts');
  const { coincide } = await import('../lib/clientes/movimientos.ts');
  const compra = { tipo: 'compra' as const, id: 'v', fecha: '2026-01-01T12:00:00Z', comprobante: 'Factura B 0001-00000003', formaPago: 'Tarjeta', total: 1, items: [{ nombre: 'Bujía 2T', cantidad: 2 }], ordenServicio: null };
  const servicio = { tipo: 'servicio' as const, id: 'o', fecha: '2026-01-02T12:00:00Z', numero: 9, equipo: 'Motosierra Stihl', estado: 'TERMINADO', entregada: true, total: 1, items: [{ nombre: 'Bujía Champion', cantidad: 1 }] };
  assert.ok(coincide(textoEntrada(compra), 'bujia tarjeta'));
  assert.ok(!coincide(textoEntrada(compra), 'bujia efectivo'));
  assert.ok(coincide(textoEntrada(servicio), 'bujia servicio'));
  assert.ok(coincide(textoEntrada(servicio), 'stihl'));
});
