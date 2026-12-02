import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cobraPrecioLista, precioListaDe, precioSegunPago } from '../lib/precios.ts';
import { preciosParaCliente } from '../lib/catalogo.ts';

test('efectivo cobra el precio de siempre; lo demás, el de lista', () => {
  const p = { precioVenta: '1000', precioLista: '1200' };
  assert.equal(precioSegunPago(p, 'Efectivo'), 1000);
  assert.equal(precioSegunPago(p, 'Tarjeta'), 1200);
  assert.equal(precioSegunPago(p, 'Transferencia'), 1200);
  assert.equal(precioSegunPago(p, 'Cuenta Corriente'), 1200);
  assert.ok(!cobraPrecioLista('Efectivo') && cobraPrecioLista('Tarjeta'));
});

test('sin precio de lista hay un solo precio (como hasta ahora)', () => {
  for (const precioLista of [null, undefined, '', '0', 0]) {
    const p = { precioVenta: 1000, precioLista };
    assert.equal(precioListaDe(p), null);
    assert.equal(precioSegunPago(p, 'Tarjeta'), 1000);
  }
});

test('el catálogo para clientes muestra los mismos precios que cobra el POS', () => {
  const base = { codigo: 'A', nombre: 'Bujía', categoria: null, marca: null, precioVenta: 1000, precioCredito: 1100, lista: { precioContado: 950, precioTarjeta: 1300 } };
  assert.deepEqual(preciosParaCliente({ ...base, precioLista: 1200 }), { efectivo: 1000, tarjeta: 1200 });
  // Sin precio de lista propio: como antes, lo que trae la lista del proveedor
  assert.deepEqual(preciosParaCliente({ ...base, precioLista: null }), { efectivo: 950, tarjeta: 1300 });
  assert.deepEqual(preciosParaCliente({ ...base, precioLista: null, lista: null }), { efectivo: 1000, tarjeta: 1100 });
});
