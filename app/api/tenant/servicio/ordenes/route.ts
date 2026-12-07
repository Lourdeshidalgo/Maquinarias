import { NextResponse, type NextRequest } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getUserId } from '@/lib/tenant';
import { rutaServicio } from '@/lib/servicio/api';
import { crearOrden } from '@/lib/servicio/ordenes';
import { ESTADOS_SERVICIO, estaEntregada, estadoActual, nombresDe, totalesServicio, type EstadoServicio } from '@/lib/servicio/estados';

// GET /api/tenant/servicio/ordenes?estado=COTIZADO&search=&tecnico=&desde=AAAA-MM-DD&hasta=AAAA-MM-DD&page=1
// Con exportar=1 devuelve todas las que coinciden (hasta 10.000), sin paginar, para bajar a Excel.
export async function GET(req: NextRequest) {
  return rutaServicio(req, async (empresaId) => {
    const sp = req.nextUrl.searchParams;
    const estado = sp.get('estado');
    const search = (sp.get('search') || '').trim();
    const page = Math.max(1, parseInt(sp.get('page') || '1', 10) || 1);
    const exportar = sp.get('exportar') === '1';
    const pageSize = exportar ? 10_000 : 30;
    const tecnico = (sp.get('tecnico') || '').trim();
    const desde = sp.get('desde');
    const hasta = sp.get('hasta');

    const where: Prisma.OrdenServicioWhereInput = { empresaId };
    // En curso: pendientes, aceptadas y terminadas que todavía no se entregaron
    const activas: Prisma.OrdenServicioWhereInput = { estado: { notIn: ['ENTREGADO', 'CANCELADO', 'NO_ACEPTADO'] }, entregadoAt: null, ventaId: null };
    if (estado === 'ACTIVAS') Object.assign(where, activas);
    // Para cobrar desde el Punto de venta: aceptadas o terminadas, sin entregar y con presupuesto
    if (estado === 'COBRABLES') {
      Object.assign(where, {
        estado: { in: [...nombresDe('ACEPTADO'), ...nombresDe('TERMINADO')].filter((e) => e !== 'ENTREGADO') },
        entregadoAt: null, ventaId: null, items: { some: {} },
      });
    }
    if (tecnico === '__SIN__') where.tecnico = null;
    else if (tecnico) where.tecnico = { equals: tecnico, mode: 'insensitive' };
    const esFecha = (f: string | null) => !!f && /^\d{4}-\d{2}-\d{2}$/.test(f);
    if (esFecha(desde) || esFecha(hasta)) {
      where.createdAt = {
        ...(esFecha(desde) ? { gte: new Date(`${desde}T00:00:00-03:00`) } : {}),
        ...(esFecha(hasta) ? { lte: new Date(`${hasta}T23:59:59.999-03:00`) } : {}),
      };
    }
    else if (estado && ESTADOS_SERVICIO.some((e) => e.estado === estado)) where.estado = { in: nombresDe(estado as EstadoServicio) };
    if (search) {
      const n = parseInt(search.replace(/\D/g, ''), 10);
      where.OR = [
        { clienteNombre: { contains: search, mode: 'insensitive' } },
        { clienteTelefono: { contains: search, mode: 'insensitive' } },
        { equipoTipo: { contains: search, mode: 'insensitive' } },
        { equipoMarca: { contains: search, mode: 'insensitive' } },
        { equipoModelo: { contains: search, mode: 'insensitive' } },
        { equipoSerie: { contains: search, mode: 'insensitive' } },
        { ordenExterna: { contains: search, mode: 'insensitive' } },
        ...(Number.isFinite(n) ? [{ numero: n }] : []),
      ];
    }

    const [total, ordenes, porEstado, enCurso] = await Promise.all([
      prisma.ordenServicio.count({ where }),
      prisma.ordenServicio.findMany({
        where,
        include: { items: { select: { tipo: true, cantidad: true, precioUnitario: true } } },
        orderBy: { numero: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.ordenServicio.groupBy({ by: ['estado'], where: { empresaId }, _count: { _all: true } }),
      prisma.ordenServicio.count({ where: { empresaId, ...activas } }),
    ]);
    // Contadores con los nombres de ahora (suma los estados de antes, si quedó alguno)
    const contadores: Record<string, number> = { ACTIVAS: enCurso };
    for (const p of porEstado) contadores[estadoActual(p.estado)] = (contadores[estadoActual(p.estado)] ?? 0) + p._count._all;

    return NextResponse.json({
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      contadores,
      ordenes: ordenes.map((o) => ({
        id: o.id, numero: o.numero, estado: estadoActual(o.estado), entregada: estaEntregada(o), clienteNombre: o.clienteNombre, clienteTelefono: o.clienteTelefono,
        equipo: [o.equipoTipo, o.equipoMarca, o.equipoModelo].filter(Boolean).join(' '), equipoSerie: o.equipoSerie,
        tecnico: o.tecnico, fallaReportada: o.fallaReportada, modalidad: o.modalidad, senaMonto: o.senaMonto.toNumber(),
        tipoOrden: o.tipoOrden, ordenExterna: o.ordenExterna, diagnostico: o.diagnostico, equipoTipo: o.equipoTipo, equipoMarca: o.equipoMarca, equipoModelo: o.equipoModelo, createdAt: o.createdAt, updatedAt: o.updatedAt, fechaPrometida: o.fechaPrometida,
        total: totalesServicio(o.items.map((i) => ({ tipo: i.tipo, cantidad: i.cantidad.toNumber(), precioUnitario: i.precioUnitario.toNumber() }))).total,
      })),
    });
  });
}

// POST /api/tenant/servicio/ordenes → nueva orden (estado Pendiente)
export async function POST(req: NextRequest) {
  return rutaServicio(req, async (empresaId) => {
    const orden = await crearOrden(empresaId, getUserId(req), await req.json());
    return NextResponse.json({ id: orden.id, numero: orden.numero, clienteNuevo: orden.clienteNuevo }, { status: 201 });
  });
}
