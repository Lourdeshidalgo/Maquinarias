import { NextResponse, type NextRequest } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getTenantId } from '@/lib/tenant';
import { tieneModuloMaquinaria } from '@/lib/modulos';
import { FORMA_SIN_CARGO, limiteDia, patronesBusqueda, type Movimiento } from '@/lib/clientes/movimientos';

const POR_PAGINA = 50;
const n = (v: { toNumber(): number }) => v.toNumber();
const comprobante = (v: { tipoComprobante: string; puntoVenta: number; numeroComprobante: number }) =>
  `${v.tipoComprobante} ${String(v.puntoVenta).padStart(4, '0')}-${String(v.numeroComprobante).padStart(8, '0')}`;

// Cada palabra es un patrón que acepta las vocales con o sin acento (ver patronesBusqueda).
const conPalabras = (texto: Prisma.Sql, patrones: string[]) =>
  patrones.length ? Prisma.sql` AND ${Prisma.join(patrones.map((p) => Prisma.sql`${texto} ~* ${p}`), ' AND ')}` : Prisma.empty;

// GET /api/tenant/historial-ventas?q=bujia&clienteId=&formaPago=&desde=AAAA-MM-DD&hasta=&servicio=1&page=1
// Cada renglón vendido (y lo entregado sin cobrar por servicio técnico): a quién, cuándo, cómo pagó.
export async function GET(req: NextRequest) {
  try {
    const empresaId = getTenantId(req);
    const q = req.nextUrl.searchParams;
    const palabras = patronesBusqueda(q.get('q') ?? '');
    const clienteId = q.get('clienteId') || null;
    const formaPago = q.get('formaPago') || null;
    const soloServicio = q.get('servicio') === '1';
    const desde = limiteDia(q.get('desde'), false);
    const hasta = limiteDia(q.get('hasta'), true);
    const page = Math.max(1, parseInt(q.get('page') || '1', 10) || 1);
    const conServicio = await tieneModuloMaquinaria(empresaId);

    const ventas = formaPago === FORMA_SIN_CARGO ? null : Prisma.sql`
      SELECT 'V'::text AS t, vi.id, v.fecha AS fecha
      FROM "VentaItem" vi
      JOIN "Venta" v ON v.id = vi."ventaId"
      JOIN "Cliente" c ON c.id = v."clienteId"
      LEFT JOIN "Producto" p ON p.id = vi."productoId"
      LEFT JOIN "OrdenServicio" os ON os."ventaId" = v.id
      WHERE v."empresaId" = ${empresaId} AND v.estado IN ('COMPLETADO', 'DEMO')
        ${clienteId ? Prisma.sql`AND v."clienteId" = ${clienteId}` : Prisma.empty}
        ${formaPago ? Prisma.sql`AND v."formaPago" = ${formaPago}` : Prisma.empty}
        ${soloServicio ? Prisma.sql`AND os.id IS NOT NULL` : Prisma.empty}
        ${desde ? Prisma.sql`AND v.fecha >= ${desde}` : Prisma.empty}
        ${hasta ? Prisma.sql`AND v.fecha <= ${hasta}` : Prisma.empty}
        ${conPalabras(Prisma.sql`concat_ws(' ', vi."productoName", p.codigo, p."codigoFabricante", c."razonSocial", c."nroDoc", v."tipoComprobante", lpad(v."puntoVenta"::text, 4, '0') || '-' || lpad(v."numeroComprobante"::text, 8, '0'), os.numero::text)`, palabras)}`;

    // Órdenes entregadas sin cobrar (garantía o sin cargo): no tienen venta, pero el repuesto se entregó.
    const sinCargo = !conServicio || (formaPago && formaPago !== FORMA_SIN_CARGO) ? null : Prisma.sql`
      SELECT 'S'::text AS t, oi.id, o."entregadoAt" AS fecha
      FROM "OrdenServicioItem" oi
      JOIN "OrdenServicio" o ON o.id = oi."ordenId"
      LEFT JOIN "Cliente" c ON c.id = o."clienteId"
      LEFT JOIN "Producto" p ON p.id = oi."productoId"
      WHERE o."empresaId" = ${empresaId} AND o."entregadoAt" IS NOT NULL AND o."ventaId" IS NULL
        ${clienteId ? Prisma.sql`AND o."clienteId" = ${clienteId}` : Prisma.empty}
        ${desde ? Prisma.sql`AND o."entregadoAt" >= ${desde}` : Prisma.empty}
        ${hasta ? Prisma.sql`AND o."entregadoAt" <= ${hasta}` : Prisma.empty}
        ${conPalabras(Prisma.sql`concat_ws(' ', oi.descripcion, p.codigo, p."codigoFabricante", coalesce(c."razonSocial", o."clienteNombre"), c."nroDoc", o.numero::text, o."equipoTipo", o."equipoMarca", o."equipoModelo")`, palabras)}`;

    const partes = [ventas, sinCargo].filter((x): x is Prisma.Sql => !!x);
    if (!partes.length) return NextResponse.json({ movimientos: [], total: 0, page, porPagina: POR_PAGINA, conServicio });

    const filas = await prisma.$queryRaw<{ t: 'V' | 'S'; id: string; total: bigint }[]>`
      SELECT t, id, count(*) OVER () AS total FROM (${Prisma.join(partes, ' UNION ALL ')}) f
      ORDER BY fecha DESC, id LIMIT ${POR_PAGINA} OFFSET ${(page - 1) * POR_PAGINA}`;
    const total = filas.length ? Number(filas[0].total) : 0;

    const [itemsVenta, itemsOrden] = await Promise.all([
      prisma.ventaItem.findMany({
        where: { id: { in: filas.filter((f) => f.t === 'V').map((f) => f.id) } },
        select: {
          id: true, productoName: true, cantidad: true, precioUnitario: true, subtotal: true, producto: { select: { codigo: true } },
          venta: {
            select: {
              id: true, fecha: true, tipoComprobante: true, puntoVenta: true, numeroComprobante: true, formaPago: true,
              cliente: { select: { id: true, razonSocial: true } }, ordenServicio: { select: { id: true, numero: true } },
            },
          },
        },
      }),
      prisma.ordenServicioItem.findMany({
        where: { id: { in: filas.filter((f) => f.t === 'S').map((f) => f.id) } },
        select: {
          id: true, descripcion: true, cantidad: true, precioUnitario: true, producto: { select: { codigo: true } },
          orden: { select: { id: true, numero: true, entregadoAt: true, clienteNombre: true, cliente: { select: { id: true, razonSocial: true } } } },
        },
      }),
    ]);
    const porId = new Map<string, Movimiento>();
    for (const i of itemsVenta) {
      const v = i.venta;
      porId.set(i.id, {
        id: i.id, origen: v.tipoComprobante.startsWith('Nota de Crédito') ? 'devolucion' : 'venta', fecha: v.fecha.toISOString(),
        cliente: { id: v.cliente.id, nombre: v.cliente.razonSocial }, producto: i.productoName, codigo: i.producto?.codigo ?? null,
        cantidad: n(i.cantidad), precioUnitario: n(i.precioUnitario), subtotal: n(i.subtotal),
        comprobante: comprobante(v), ventaId: v.id, formaPago: v.formaPago, ordenServicio: v.ordenServicio,
      });
    }
    for (const i of itemsOrden) {
      const o = i.orden;
      porId.set(i.id, {
        id: i.id, origen: 'servicio', fecha: (o.entregadoAt ?? new Date()).toISOString(),
        cliente: o.cliente ? { id: o.cliente.id, nombre: o.cliente.razonSocial } : { id: '', nombre: o.clienteNombre },
        producto: i.descripcion, codigo: i.producto?.codigo ?? null, cantidad: n(i.cantidad), precioUnitario: n(i.precioUnitario),
        subtotal: n(i.cantidad) * n(i.precioUnitario), comprobante: null, ventaId: null, formaPago: FORMA_SIN_CARGO,
        ordenServicio: { id: o.id, numero: o.numero },
      });
    }

    return NextResponse.json({
      movimientos: filas.map((f) => porId.get(f.id)).filter(Boolean),
      total, page, porPagina: POR_PAGINA, conServicio,
    });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
