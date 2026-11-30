import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diferenciaStock, registrarMovimiento, sumarStock, type DatosMovimiento } from '../lib/stock/movimientos.ts';

// Base falsa: guarda el stock y los movimientos en memoria.
function baseFalsa(stockInicial: number) {
  const estado = { stock: stockInicial, movimientos: [] as Record<string, unknown>[] };
  const db = {
    producto: {
      update: async ({ data }: { data: { stockActual: { increment: number } } }) => {
        estado.stock += data.stockActual.increment;
        return { stockActual: estado.stock };
      },
    },
    movimientoStock: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        estado.movimientos.push(data);
        return data;
      },
    },
  };
  return { db: db as unknown as Parameters<typeof sumarStock>[0], estado };
}

const base: DatosMovimiento = { empresaId: 'e1', productoId: 'p1', tipo: 'VENTA', usuarioId: 'u1', ventaId: 'v1' };

test('sumarStock: una venta descuenta y deja su movimiento con el stock resultante', async () => {
  const { db, estado } = baseFalsa(10);
  const r = await sumarStock(db, base, -3);
  assert.equal(r, 7);
  assert.equal(estado.movimientos.length, 1);
  assert.deepEqual(
    { tipo: estado.movimientos[0].tipo, cantidad: estado.movimientos[0].cantidad, stockResultante: estado.movimientos[0].stockResultante, ventaId: estado.movimientos[0].ventaId },
    { tipo: 'VENTA', cantidad: -3, stockResultante: 7, ventaId: 'v1' }
  );
});

test('sumarStock: cada cambio deja un movimiento (ingreso, servicio, nota de crédito)', async () => {
  const { db, estado } = baseFalsa(0);
  await sumarStock(db, { ...base, tipo: 'INGRESO', ventaId: null }, 5);
  await sumarStock(db, { ...base, tipo: 'SERVICIO_DESCUENTO', ventaId: null, ordenServicioId: 'o1' }, -2);
  await sumarStock(db, { ...base, tipo: 'ANULACION' }, 1);
  assert.deepEqual(estado.movimientos.map((m) => [m.tipo, m.cantidad, m.stockResultante]), [
    ['INGRESO', 5, 5],
    ['SERVICIO_DESCUENTO', -2, 3],
    ['ANULACION', 1, 4],
  ]);
});

test('registrarMovimiento: sin cambio no registra nada (salvo el paso del catálogo a Stock)', async () => {
  const { db, estado } = baseFalsa(4);
  assert.equal(await registrarMovimiento(db, { ...base, tipo: 'CORRECCION' }, 0, 4), null);
  await registrarMovimiento(db, { ...base, tipo: 'PASO_A_STOCK' }, 0, 0);
  assert.equal(estado.movimientos.length, 1);
});

test('diferenciaStock: corrección directa del número, con decimales', () => {
  assert.equal(diferenciaStock(10, 7.5), -2.5);
  assert.equal(diferenciaStock({ toNumber: () => 0.1 }, 0.3), 0.2);
});
