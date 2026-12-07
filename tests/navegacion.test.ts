import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seccionActiva, seccionesVisibles } from '../lib/navegacion.ts';

test('seccionesVisibles: el dueño con módulos de costos y maquinaria ve las 8 secciones', () => {
  const s = seccionesVisibles({ rol: 'OWNER', moduloCostos: true, moduloMaquinaria: true });
  assert.deepEqual(s.map((x) => x.nombre), ['Punto de venta', 'Caja', 'Productos', 'Clientes', 'Servicio técnico', 'Proveedores', 'Reportes', 'Configuración']);
  assert.deepEqual(s.find((x) => x.nombre === 'Productos')!.pestanas.map((p) => p.nombre), ['Catálogo', 'Stock', 'Repuestos', 'Máquinas', 'Despieces', 'Edición rápida de costos']);
  assert.equal(s.find((x) => x.nombre === 'Productos')!.href, '/dashboard/catalogo');
});

test('seccionesVisibles: sin módulo de costos no aparecen sus pestañas', () => {
  const s = seccionesVisibles({ rol: 'OWNER', moduloCostos: false, moduloMaquinaria: true });
  assert.deepEqual(s.find((x) => x.nombre === 'Proveedores')!.pestanas.map((p) => p.nombre), ['Proveedores']);
  assert.ok(!s.find((x) => x.nombre === 'Productos')!.pestanas.some((p) => p.nombre === 'Edición rápida de costos'));
  assert.ok(!s.find((x) => x.nombre === 'Configuración')!.pestanas.some((p) => p.nombre === 'Ganancia y precios'));
});

test('seccionesVisibles: el empleado ve solo lo que puede usar', () => {
  const s = seccionesVisibles({ rol: 'EMPLOYEE', moduloCostos: true, moduloMaquinaria: true });
  assert.deepEqual(s.map((x) => x.nombre), ['Punto de venta', 'Caja', 'Productos', 'Servicio técnico']);
  assert.deepEqual(s.find((x) => x.nombre === 'Productos')!.pestanas.map((p) => p.nombre), ['Catálogo', 'Stock', 'Repuestos', 'Máquinas', 'Despieces']);
});

test('seccionActiva: encuentra la sección y la pestaña por la ruta (también subrutas y pantallas relacionadas)', () => {
  const s = seccionesVisibles({ rol: 'OWNER', moduloCostos: true, moduloMaquinaria: true });
  assert.deepEqual(pick(seccionActiva('/dashboard/egresos', s)), ['Caja', 'Egresos']);
  assert.deepEqual(pick(seccionActiva('/dashboard/costos/importaciones', s)), ['Proveedores', 'Importar lista']);
  assert.deepEqual(pick(seccionActiva('/dashboard/servicio/123', s)), ['Servicio técnico', 'Órdenes de servicio']);
  assert.deepEqual(pick(seccionActiva('/dashboard/productos-destacados', s)), ['Productos', 'Stock']);
  assert.deepEqual(pick(seccionActiva('/dashboard/despieces/abc', s)), ['Productos', 'Despieces']);
  assert.equal(seccionActiva('/dashboard', s), null);
});

test('seccionesVisibles: sin módulo de maquinaria no aparecen Catálogo, Repuestos ni Servicio técnico', () => {
  const s = seccionesVisibles({ rol: 'OWNER', moduloCostos: true, moduloMaquinaria: false });
  assert.deepEqual(s.map((x) => x.nombre), ['Punto de venta', 'Caja', 'Productos', 'Clientes', 'Proveedores', 'Reportes', 'Configuración']);
  const productos = s.find((x) => x.nombre === 'Productos')!;
  assert.deepEqual(productos.pestanas.map((p) => p.nombre), ['Stock', 'Edición rápida de costos']);
  assert.equal(productos.href, '/dashboard/productos');
  assert.equal(seccionActiva('/dashboard/servicio/123', s), null);
  assert.equal(seccionActiva('/dashboard/catalogo', s), null);
  assert.equal(seccionActiva('/dashboard/repuestos', s), null);
  assert.equal(seccionActiva('/dashboard/despieces/abc', s), null);
});

test('seccionesVisibles: sin ningún módulo (valor ausente) el empleado ve solo lo básico', () => {
  const s = seccionesVisibles({ rol: 'EMPLOYEE' });
  assert.deepEqual(s.map((x) => x.nombre), ['Punto de venta', 'Caja', 'Productos']);
  assert.deepEqual(s.find((x) => x.nombre === 'Productos')!.pestanas.map((p) => p.nombre), ['Stock']);
});

test('seccionesVisibles: el empleado con módulo de maquinaria ve Catálogo, Repuestos y Servicio técnico', () => {
  const s = seccionesVisibles({ rol: 'EMPLOYEE', moduloMaquinaria: true });
  assert.deepEqual(s.map((x) => x.nombre), ['Punto de venta', 'Caja', 'Productos', 'Servicio técnico']);
  assert.deepEqual(s.find((x) => x.nombre === 'Productos')!.pestanas.map((p) => p.nombre), ['Catálogo', 'Stock', 'Repuestos', 'Máquinas', 'Despieces']);
});

const pick = (r: ReturnType<typeof seccionActiva>) => (r ? [r.seccion.nombre, r.pestana.nombre] : null);
