import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getTenantId } from '@/lib/tenant';
import { tieneModuloMaquinaria } from '@/lib/modulos';
import { estaEntregada, totalesServicio } from '@/lib/servicio/estados';
import { armarHistorial, type EntradaHistorial } from '@/lib/clientes/historial';

const MAX = 100;
const n = (v: { toNumber(): number }) => v.toNumber();
const comprobante = (v: { tipoComprobante: string; puntoVenta: number; numeroComprobante: number }) =>
  `${v.tipoComprobante} ${String(v.puntoVenta).padStart(4, '0')}-${String(v.numeroComprobante).padStart(8, '0')}`;

// GET /api/tenant/clientes/:id/historial → qué compró (cuándo, comprobante, cómo pagó, qué llevó)
// y, con el módulo "Maquinaria y repuestos", sus órdenes de servicio técnico. Del más nuevo al más viejo.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const empresaId = getTenantId(req);
    const { id } = await params;
    const cliente = await prisma.cliente.findFirst({ where: { id, empresaId }, select: { id: true } });
    if (!cliente) return NextResponse.json({ error: 'Cliente no encontrado.' }, { status: 404 });
    const conServicio = await tieneModuloMaquinaria(empresaId);

    const [ventas, ordenes, pagos] = await Promise.all([
      prisma.venta.findMany({
        where: { empresaId, clienteId: id, estado: { in: ['COMPLETADO', 'DEMO'] } },
        select: {
          id: true, fecha: true, tipoComprobante: true, puntoVenta: true, numeroComprobante: true, formaPago: true, total: true,
          items: { select: { productoName: true, cantidad: true, precioUnitario: true, subtotal: true } },
          ordenServicio: { select: { id: true, numero: true } },
        },
        orderBy: { fecha: 'desc' },
        take: MAX,
      }),
      conServicio
        ? prisma.ordenServicio.findMany({
            where: { empresaId, clienteId: id },
            select: {
              id: true, numero: true, createdAt: true, estado: true, entregadoAt: true, ventaId: true, equipoTipo: true, equipoMarca: true, equipoModelo: true,
              items: { select: { tipo: true, descripcion: true, cantidad: true, precioUnitario: true }, orderBy: { posicion: 'asc' } },
            },
            orderBy: { createdAt: 'desc' },
            take: MAX,
          })
        : Promise.resolve([]),
      // Pagos a cuenta corriente (los cargos y devoluciones ya están como compras y devoluciones)
      prisma.movimientoCuentaCorriente.findMany({
        where: { empresaId, clienteId: id, tipo: 'HABER', ventaId: null },
        select: { id: true, fecha: true, concepto: true, importe: true, saldoResultante: true },
        orderBy: { fecha: 'desc' },
        take: MAX,
      }),
    ]);

    const entradas: EntradaHistorial[] = [
      ...ventas.map((v): EntradaHistorial => ({
        tipo: v.tipoComprobante.startsWith('Nota de Crédito') ? 'devolucion' : 'compra',
        id: v.id,
        fecha: v.fecha.toISOString(),
        comprobante: comprobante(v),
        formaPago: v.formaPago,
        total: n(v.total),
        // La mano de obra se factura con un producto interno: en el historial se ve con su descripción
        items: v.items.map((i) => ({ nombre: i.productoName, cantidad: n(i.cantidad), precioUnitario: n(i.precioUnitario), subtotal: n(i.subtotal) })),
        ordenServicio: v.ordenServicio,
      })),
      ...ordenes.map((o): EntradaHistorial => ({
        tipo: 'servicio',
        id: o.id,
        fecha: o.createdAt.toISOString(),
        numero: o.numero,
        equipo: [o.equipoTipo, o.equipoMarca, o.equipoModelo].filter(Boolean).join(' '),
        estado: o.estado,
        entregada: estaEntregada(o),
        total: totalesServicio(o.items.map((i) => ({ tipo: i.tipo, cantidad: n(i.cantidad), precioUnitario: n(i.precioUnitario) }))).total,
        items: o.items.map((i) => ({ nombre: i.descripcion, cantidad: n(i.cantidad) })),
      })),
      ...pagos.map((p): EntradaHistorial => ({
        tipo: 'pago', id: p.id, fecha: p.fecha.toISOString(), concepto: p.concepto, total: n(p.importe), saldo: n(p.saldoResultante), items: [],
      })),
    ];

    return NextResponse.json({
      conServicio, historial: armarHistorial(entradas), hayMas: ventas.length === MAX || ordenes.length === MAX || pagos.length === MAX,
    });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
