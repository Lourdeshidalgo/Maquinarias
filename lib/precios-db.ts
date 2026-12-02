import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

/**
 * El precio de lista acompaña al de efectivo cuando el sistema cambia precios en lote (dólar,
 * lista nueva, reglas, precios aprobados): mantiene la misma proporción. Se llama ANTES de
 * actualizar precioVenta, porque usa el precio de efectivo que tenía.
 */
export async function acompanarPrecioLista(
  db: Prisma.TransactionClient | typeof prisma,
  empresaId: string,
  nuevos: { id: string; precioVenta: number }[]
) {
  const validos = nuevos.filter((x) => Number.isFinite(x.precioVenta) && x.precioVenta > 0);
  for (let i = 0; i < validos.length; i += 1000) {
    const lote = validos.slice(i, i + 1000);
    await db.$executeRaw`
      UPDATE "Producto" p SET "precioLista" = ROUND(p."precioLista" * v.nuevo / p."precioVenta")
      FROM (VALUES ${Prisma.join(lote.map((x) => Prisma.sql`(${x.id}::text, ${x.precioVenta}::numeric)`))}) AS v(id, nuevo)
      WHERE p.id = v.id AND p."empresaId" = ${empresaId} AND p."precioLista" IS NOT NULL AND p."precioVenta" > 0`;
  }
}
