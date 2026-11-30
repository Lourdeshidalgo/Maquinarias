import type { Prisma } from '@prisma/client';
import { enRojo, ordenarVariantes, stockTotal, type VarianteBase } from '@/lib/stock/variantes';

// Listados con variantes agrupadas (Stock y Punto de venta del módulo "Maquinaria y repuestos"):
// cada variante se muestra bajo su repuesto madre y se pagina por renglón (madre o producto
// suelto), no por producto.

type Db = Pick<Prisma.TransactionClient, 'producto' | 'repuestoGrupo'>;

/** Renglones de la página: el madre aparece donde aparece su primera variante (por nombre). */
export async function renglonesDePagina(db: Db, where: Prisma.ProductoWhereInput, page: number, pageSize: number) {
  const coinciden = await db.producto.findMany({ where, select: { id: true, grupoId: true }, orderBy: { nombre: 'asc' } });
  const claves: string[] = [];
  const vistas = new Set<string>();
  for (const p of coinciden) {
    const k = p.grupoId ? `g:${p.grupoId}` : `p:${p.id}`;
    if (!vistas.has(k)) {
      vistas.add(k);
      claves.push(k);
    }
  }
  const pagina = claves.slice((page - 1) * pageSize, page * pageSize);
  return {
    total: claves.length,
    totalPages: Math.max(1, Math.ceil(claves.length / pageSize)),
    pagina,
    idsSueltos: pagina.filter((k) => k.startsWith('p:')).map((k) => k.slice(2)),
    idsGrupo: pagina.filter((k) => k.startsWith('g:')).map((k) => k.slice(2)),
  };
}

export type Grupo = { id: string; nombre: string; categoria: string | null; imagenUrl: string | null };
type Item = VarianteBase & { grupoId: string | null };
export type Fila<T extends Item> =
  | { tipo: 'producto'; producto: T & { rojo: boolean } }
  | { tipo: 'grupo'; grupo: Grupo; stockTotal: number; rojo: boolean; variantes: ReturnType<typeof ordenarVariantes<T>> };

export async function gruposPorId(db: Db, empresaId: string, ids: string[]) {
  const grupos = ids.length
    ? await db.repuestoGrupo.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, nombre: true, categoria: true, imagenUrl: true } })
    : [];
  return new Map(grupos.map((g) => [g.id, g]));
}

/** Arma las filas de la página con los productos ya cargados (sueltos y todas las variantes de cada grupo). */
export function armarFilas<T extends Item>(
  pagina: string[],
  items: T[],
  grupos: Map<string, Grupo>,
  opciones: { soloDisponibles?: boolean } = {}
): Fila<T>[] {
  const porId = new Map(items.map((p) => [p.id, p]));
  return pagina.flatMap((k): Fila<T>[] => {
    if (k.startsWith('p:')) {
      const producto = porId.get(k.slice(2));
      return producto ? [{ tipo: 'producto', producto: { ...producto, rojo: enRojo(producto) } }] : [];
    }
    const grupo = grupos.get(k.slice(2));
    let variantes = items.filter((p) => p.grupoId === k.slice(2));
    if (opciones.soloDisponibles) variantes = variantes.filter((p) => !enRojo(p));
    if (!grupo || !variantes.length) return [];
    return [{ tipo: 'grupo', grupo, stockTotal: stockTotal(variantes), rojo: variantes.every((v) => enRojo(v)), variantes: ordenarVariantes(variantes) }];
  });
}
