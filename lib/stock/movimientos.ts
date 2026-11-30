import type { Prisma } from '@prisma/client';

// Movimientos de stock: cada cambio de Producto.stockActual deja un registro con quién,
// cuándo, cuánto (+ entra, − sale), cómo quedó y de dónde vino (venta, orden, importación).
// Se escribe SIEMPRE en la misma transacción que el cambio de stock, si no se desfasa.
// Este archivo no importa prisma: recibe el cliente (o la transacción) para poder probarlo.

export const TIPOS_MOVIMIENTO = {
  VENTA: 'Venta',
  ANULACION: 'Nota de crédito',
  SERVICIO_DESCUENTO: 'Servicio técnico (se usó)',
  SERVICIO_DEVOLUCION: 'Servicio técnico (volvió)',
  INGRESO: 'Ingreso',
  EGRESO: 'Egreso / merma',
  AJUSTE: 'Ajuste',
  CORRECCION: 'Corrección',
  ALTA: 'Stock inicial',
  PASO_A_STOCK: 'Pasó del catálogo a Stock',
} as const;

export type TipoMovimiento = keyof typeof TIPOS_MOVIMIENTO;

export const esTipoMovimiento = (t: unknown): t is TipoMovimiento =>
  typeof t === 'string' && Object.prototype.hasOwnProperty.call(TIPOS_MOVIMIENTO, t);

export type DatosMovimiento = {
  empresaId: string;
  productoId: string;
  tipo: TipoMovimiento;
  usuarioId?: string | null;
  ventaId?: string | null;
  ordenServicioId?: string | null;
  importacionId?: string | null;
  detalle?: string | null;
};

type Db = {
  producto: Pick<Prisma.TransactionClient['producto'], 'update'>;
  movimientoStock: Pick<Prisma.TransactionClient['movimientoStock'], 'create'>;
};

type Numero = number | { toNumber(): number };
const num = (v: Numero) => (typeof v === 'number' ? v : v.toNumber());
const redondear = (v: number) => Math.round(v * 1000) / 1000;

/** Deja el movimiento de un cambio de stock que ya se hizo. No registra nada si la cantidad es 0, salvo PASO_A_STOCK. */
export async function registrarMovimiento(db: Db, m: DatosMovimiento, cantidad: number, stockResultante: number) {
  const c = redondear(cantidad);
  if (c === 0 && m.tipo !== 'PASO_A_STOCK') return null;
  return db.movimientoStock.create({
    data: {
      empresaId: m.empresaId,
      productoId: m.productoId,
      tipo: m.tipo,
      cantidad: c,
      stockResultante: redondear(stockResultante),
      usuarioId: m.usuarioId ?? null,
      ventaId: m.ventaId ?? null,
      ordenServicioId: m.ordenServicioId ?? null,
      importacionId: m.importacionId ?? null,
      detalle: m.detalle ? m.detalle.slice(0, 500) : null,
    },
  });
}

/** Suma (cantidad > 0) o resta (cantidad < 0) stock y deja el movimiento. Devuelve el stock resultante. */
export async function sumarStock(db: Db, m: DatosMovimiento, cantidad: number, extra: Prisma.ProductoUpdateInput = {}): Promise<number> {
  const p = await db.producto.update({
    where: { id: m.productoId },
    data: { ...extra, stockActual: { increment: cantidad } },
    select: { stockActual: true },
  });
  const resultante = num(p.stockActual as Numero);
  await registrarMovimiento(db, m, cantidad, resultante);
  return resultante;
}

/** Diferencia con signo entre dos valores de stock (para cuando se fija el número directamente). */
export const diferenciaStock = (anterior: Numero, nuevo: Numero) => redondear(num(nuevo) - num(anterior));
