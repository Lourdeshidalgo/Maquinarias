import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getTenantId } from '@/lib/tenant';
import { bloquearSinModuloMaquinaria } from '@/lib/modulos';
import { TIPOS_MOVIMIENTO, esTipoMovimiento } from '@/lib/stock/movimientos';

const POR_PAGINA = 30;
const comprobante = (v: { tipoComprobante: string; puntoVenta: number; numeroComprobante: number }) =>
  `${v.tipoComprobante} ${String(v.puntoVenta).padStart(4, '0')}-${String(v.numeroComprobante).padStart(8, '0')}`;

// GET /api/tenant/productos/:id/movimientos?tipo=&page=
// Historia del stock del producto, del más nuevo al más viejo (solo con el módulo "Maquinaria y repuestos").
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const empresaId = getTenantId(req);
    const bloqueo = await bloquearSinModuloMaquinaria(empresaId);
    if (bloqueo) return bloqueo;
    const { id } = await params;
    const q = req.nextUrl.searchParams;
    const page = Math.max(1, parseInt(q.get('page') || '1', 10) || 1);
    const tipo = q.get('tipo');

    const producto = await prisma.producto.findFirst({
      where: { id, empresaId },
      select: { id: true, codigo: true, nombre: true, stockActual: true, unidad: true },
    });
    if (!producto) return NextResponse.json({ error: 'Producto no encontrado.' }, { status: 404 });

    const where = { empresaId, productoId: id, ...(esTipoMovimiento(tipo) ? { tipo } : {}) };
    const [total, movimientos, primero] = await Promise.all([
      prisma.movimientoStock.count({ where }),
      prisma.movimientoStock.findMany({
        where,
        include: { usuario: { select: { nombre: true } } },
        orderBy: { fecha: 'desc' },
        skip: (page - 1) * POR_PAGINA,
        take: POR_PAGINA,
      }),
      // Desde cuándo hay registro en este comercio (no hay movimientos anteriores a esta versión)
      prisma.movimientoStock.findFirst({ where: { empresaId }, orderBy: { fecha: 'asc' }, select: { fecha: true } }),
    ]);

    // Datos para el link a cada origen
    const idsVenta = [...new Set(movimientos.map((m) => m.ventaId).filter((x): x is string => !!x))];
    const idsOrden = [...new Set(movimientos.map((m) => m.ordenServicioId).filter((x): x is string => !!x))];
    const idsImp = [...new Set(movimientos.map((m) => m.importacionId).filter((x): x is string => !!x))];
    const [ventas, ordenes, importaciones] = await Promise.all([
      idsVenta.length
        ? prisma.venta.findMany({ where: { empresaId, id: { in: idsVenta } }, select: { id: true, tipoComprobante: true, puntoVenta: true, numeroComprobante: true } })
        : [],
      idsOrden.length ? prisma.ordenServicio.findMany({ where: { empresaId, id: { in: idsOrden } }, select: { id: true, numero: true } }) : [],
      idsImp.length ? prisma.importacionLista.findMany({ where: { empresaId, id: { in: idsImp } }, select: { id: true, archivoNombre: true } }) : [],
    ]);
    const ventaPor = new Map(ventas.map((v) => [v.id, comprobante(v)]));
    const ordenPor = new Map(ordenes.map((o) => [o.id, o.numero]));
    const impPor = new Map(importaciones.map((i) => [i.id, i.archivoNombre]));

    return NextResponse.json({
      producto: { ...producto, stockActual: producto.stockActual.toNumber() },
      desde: primero?.fecha ?? null,
      tipos: TIPOS_MOVIMIENTO,
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / POR_PAGINA)),
      movimientos: movimientos.map((m) => {
        let origen: { texto: string; href: string } | null = null;
        if (m.ventaId) origen = { texto: ventaPor.get(m.ventaId) ?? 'Venta', href: '/dashboard/comprobantes' };
        else if (m.ordenServicioId) {
          const n = ordenPor.get(m.ordenServicioId);
          origen = { texto: n ? `Orden N° ${n}` : 'Orden de servicio', href: `/dashboard/servicio/${m.ordenServicioId}` };
        } else if (m.importacionId) {
          origen = { texto: impPor.get(m.importacionId) ?? 'Importación', href: `/dashboard/costos/importar?id=${m.importacionId}` };
        }
        return {
          id: m.id,
          fecha: m.fecha,
          tipo: m.tipo,
          tipoTexto: esTipoMovimiento(m.tipo) ? TIPOS_MOVIMIENTO[m.tipo] : m.tipo,
          cantidad: m.cantidad.toNumber(),
          stockResultante: m.stockResultante.toNumber(),
          usuario: m.usuario?.nombre ?? null,
          detalle: m.detalle,
          origen,
        };
      }),
    });
  } catch (error) {
    console.error('Movimientos de stock:', error);
    return NextResponse.json({ error: (error as Error).message || 'Error inesperado.' }, { status: 500 });
  }
}
