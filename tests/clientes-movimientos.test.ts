import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coincide, limiteDia, patronesBusqueda, sinAcentos } from '../lib/clientes/movimientos.ts';

const busca = (q: string, texto: string) => patronesBusqueda(q).every((p) => new RegExp(p, 'i').test(texto));

test('sinAcentos saca tildes y pasa a minúsculas', () => {
  assert.equal(sinAcentos('Bujía ÑANDÚ'), 'bujia nandu');
});

test('"bujia" encuentra "Bujía" y al revés', () => {
  assert.ok(busca('bujia', 'Bujía 2T genérica Torch'));
  assert.ok(busca('BUJÍA', 'bujia suelta'));
  assert.ok(busca('bujia torch', 'Bujía 2T genérica Torch'));
  assert.ok(!busca('bujia champion', 'Bujía 2T genérica Torch'));
});

test('los caracteres especiales se buscan literalmente', () => {
  assert.ok(busca('3/8', 'Cadena 3/8 72 eslabones'));
  assert.ok(busca('a(b', 'xa(by'));
  assert.ok(!busca('1.5', 'Filtro 125'));
  assert.ok(busca('0001-00000005', 'Factura A 0001-00000005'));
});

test('sin texto no hay patrones', () => {
  assert.deepEqual(patronesBusqueda('   '), []);
});

test('coincide filtra en pantalla sin acentos', () => {
  assert.ok(coincide('Compra Bujía Torch Efectivo', 'bujia efectivo'));
  assert.ok(!coincide('Compra Bujía Torch Efectivo', 'bujia tarjeta'));
});

test('limiteDia usa el día de Argentina', () => {
  assert.equal(limiteDia('2026-11-30', false)?.toISOString(), '2026-11-30T03:00:00.000Z');
  assert.equal(limiteDia('2026-11-30', true)?.toISOString(), '2026-12-01T02:59:59.999Z');
  assert.equal(limiteDia('30/11/2026', false), null);
});
