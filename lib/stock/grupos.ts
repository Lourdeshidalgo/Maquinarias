import type { Prisma } from '@prisma/client';

// Grupos de variantes (repuesto "madre") del módulo "Maquinaria y repuestos". Reciben la
// transacción: el grupo se crea o se desarma junto con el cambio de los productos.

type Db = Prisma.TransactionClient;

export class ErrorGrupo extends Error {}

/** Grupo del producto; si no tiene, lo crea con su nombre, categoría y foto y lo pone adentro. */
export async function asegurarGrupo(db: Db, empresaId: string, productoId: string): Promise<string> {
  const p = await db.producto.findFirst({
    where: { id: productoId, empresaId, activo: true },
    select: { id: true, nombre: true, categoria: true, imagenUrl: true, grupoId: true },
  });
  if (!p) throw new ErrorGrupo('Producto no encontrado.');
  if (p.grupoId) return p.grupoId;
  const g = await db.repuestoGrupo.create({
    data: { empresaId, nombre: p.nombre, categoria: p.categoria, imagenUrl: p.imagenUrl },
    select: { id: true },
  });
  await db.producto.update({ where: { id: p.id }, data: { grupoId: g.id } });
  return g.id;
}

/** Código libre en la empresa: si ya existe (activo o no), le agrega -2, -3… (igual que la importación). */
export async function codigoLibre(db: Pick<Db, 'producto'>, empresaId: string, codigo: string): Promise<string> {
  const base = codigo.trim().slice(0, 60);
  const usados = new Set(
    (await db.producto.findMany({ where: { empresaId, codigo: { startsWith: base } }, select: { codigo: true } })).map((p) => p.codigo)
  );
  let c = base;
  for (let n = 2; usados.has(c); n++) c = `${base}-${n}`;
  return c;
}

/** Si al grupo le queda una sola variante (o ninguna), se desarma: no tiene sentido un madre con una versión. */
export async function desarmarSiQuedaUna(db: Db, empresaId: string, grupoId: string) {
  const quedan = await db.producto.findMany({ where: { empresaId, grupoId, activo: true }, select: { id: true } });
  if (quedan.length > 1) return;
  await db.producto.updateMany({ where: { empresaId, grupoId }, data: { grupoId: null } });
  await db.repuestoGrupo.deleteMany({ where: { id: grupoId, empresaId } });
}

/** "Agrupar con…": une el producto con otro (y con todo su grupo, si lo tiene). */
export async function agrupar(db: Db, empresaId: string, productoId: string, conProductoId: string) {
  if (productoId === conProductoId) throw new ErrorGrupo('Elegí otro producto.');
  const p = await db.producto.findFirst({ where: { id: productoId, empresaId, activo: true }, select: { id: true, grupoId: true } });
  if (!p) throw new ErrorGrupo('Producto no encontrado.');
  const grupoId = await asegurarGrupo(db, empresaId, conProductoId);
  if (p.grupoId === grupoId) return grupoId;
  await db.producto.update({ where: { id: p.id }, data: { grupoId } });
  if (p.grupoId) await desarmarSiQuedaUna(db, empresaId, p.grupoId);
  return grupoId;
}

/** "Sacar del grupo": la variante queda como producto suelto. */
export async function sacarDelGrupo(db: Db, empresaId: string, productoId: string) {
  const p = await db.producto.findFirst({ where: { id: productoId, empresaId }, select: { id: true, grupoId: true } });
  if (!p) throw new ErrorGrupo('Producto no encontrado.');
  if (!p.grupoId) return;
  await db.producto.update({ where: { id: p.id }, data: { grupoId: null } });
  await desarmarSiQuedaUna(db, empresaId, p.grupoId);
}
