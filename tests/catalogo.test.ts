import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cantidadValida, estadoCatalogo } from '../lib/catalogo.ts';

test('estadoCatalogo: en stock, sin stock o solo en la lista del proveedor', () => {
  assert.equal(estadoCatalogo({ soloCatalogo: false, stockActual: 6 }), 'stock');
  assert.equal(estadoCatalogo({ soloCatalogo: false, stockActual: 0 }), 'sin-stock');
  assert.equal(estadoCatalogo({ soloCatalogo: false, stockActual: -1 }), 'sin-stock');
  assert.equal(estadoCatalogo({ soloCatalogo: true, stockActual: 0 }), 'lista');
});

test('cantidadValida: 0 o más (acepta coma decimal); lo demás es inválido', () => {
  assert.equal(cantidadValida(3), 3);
  assert.equal(cantidadValida('0'), 0);
  assert.equal(cantidadValida('2,5'), 2.5);
  assert.equal(cantidadValida(''), 0);
  assert.equal(cantidadValida(-1), null);
  assert.equal(cantidadValida('abc'), null);
  assert.equal(cantidadValida(1e7), null);
});

test('gruposParaExportar: por categoría, con efectivo y tarjeta de la lista y sin productos sin precio', async () => {
  const { gruposParaExportar } = await import('../lib/catalogo.ts');
  const g = gruposParaExportar([
    { codigo: 'B2', nombre: 'Espada 16"', categoria: 'Motosierra', marca: 'Husqvarna', precioVenta: 70000, precioCredito: 77000, lista: { precioContado: 78952.5, precioTarjeta: 86847.75 } },
    { codigo: 'A1', nombre: 'Cadena 3/8', categoria: 'Motosierra', marca: null, precioVenta: 20000, precioCredito: 22000, lista: null },
    { codigo: 'C3', nombre: 'Filtro', categoria: '', marca: null, precioVenta: 0, precioCredito: 0, lista: null },
    { codigo: 'F1', nombre: 'Filtro aire', categoria: 'Filtros', marca: null, precioVenta: 5000, precioCredito: 5500, lista: null },
  ]);
  assert.deepEqual(g.map((x) => x.categoria), ['Filtros', 'Motosierra']);
  assert.deepEqual(g[1].filas, [
    { codigo: 'A1', nombre: 'Cadena 3/8', efectivo: 20000, tarjeta: 22000 },
    { codigo: 'B2', nombre: 'Espada 16" (Husqvarna)', efectivo: 78952.5, tarjeta: 86847.75 },
  ]);
});

test('nombreArchivoCatalogo: sin acentos ni símbolos', async () => {
  const { nombreArchivoCatalogo } = await import('../lib/catalogo.ts');
  assert.equal(nombreArchivoCatalogo('Molux Maquinarias', new Date(2026, 10, 24), 'pdf', 'Motosierra · "cadena"'), 'Catalogo Molux Maquinarias Motosierra cadena 24-11-2026.pdf');
});

test('tarjetasParaClientes: un repuesto con variantes es una tarjeta con la que se vende primero (la más vieja con stock)', async () => {
  const { tarjetasParaClientes } = await import('../lib/catalogo.ts');
  const grupo = { id: 'g1', nombre: 'Filtro de aire MS 250', imagenUrl: null };
  const base = { categoria: 'Filtros', marca: null, lista: null, imagenUrl: null, soloCatalogo: false };
  const r = tarjetasParaClientes([
    { ...base, codigo: 'F-ORIG', nombre: 'Filtro original', precioVenta: 9000, precioCredito: 9900, stockActual: 2, grupo, imagenUrl: 'https://x/orig.jpg', createdAt: new Date(2026, 10, 9) },
    { ...base, codigo: 'F-GEN', nombre: 'Filtro genérico', precioVenta: 4000, precioCredito: 4400, stockActual: 0, grupo, createdAt: new Date(2026, 10, 1) },
    { ...base, codigo: 'F-ALT', nombre: 'Filtro alternativo', precioVenta: 6000, precioCredito: 6600, stockActual: 5, grupo, createdAt: new Date(2026, 10, 3) },
    { ...base, codigo: 'B1', nombre: 'Bujía', precioVenta: 3000, precioCredito: 3300, stockActual: 0, soloCatalogo: true },
  ]);
  assert.equal(r.length, 1);
  assert.deepEqual(r[0].tarjetas.map((t) => [t.nombre, t.codigo, t.efectivo, t.disponible]), [
    ['Bujía', 'B1', 3000, false],
    ['Filtro de aire MS 250', 'F-ALT', 6000, true],
  ]);
  // Sin foto del madre: usa la de alguna variante
  assert.equal(r[0].tarjetas[1].imagenUrl, 'https://x/orig.jpg');
});

test('tarjetasParaClientes: si ninguna variante hay, la más barata y "A pedido"', async () => {
  const { tarjetasParaClientes } = await import('../lib/catalogo.ts');
  const grupo = { id: 'g1', nombre: 'Cadena 3/8', imagenUrl: 'https://x/g.jpg' };
  const base = { categoria: 'Cadenas', marca: null, lista: null, imagenUrl: null, soloCatalogo: false, grupo };
  const [g] = tarjetasParaClientes([
    { ...base, codigo: 'C1', nombre: 'Cadena A', precioVenta: 8000, precioCredito: 8800, stockActual: 0 },
    { ...base, codigo: 'C2', nombre: 'Cadena B', precioVenta: 7000, precioCredito: 7700, stockActual: 0, soloCatalogo: true },
  ]);
  assert.deepEqual(g.tarjetas.map((t) => [t.codigo, t.efectivo, t.disponible, t.imagenUrl]), [['C2', 7000, false, 'https://x/g.jpg']]);
});
