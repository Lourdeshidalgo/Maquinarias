import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getTenantId } from '@/lib/tenant';
import { ErrorCliente, prepararCliente } from '@/lib/clientes/datos';
import { buscarClientes } from '@/lib/clientes/busqueda';

export async function GET(req: NextRequest) {
  try {
    const empresaId = getTenantId(req);
    const { searchParams } = new URL(req.url);

    // Paginación opcional: si viene ?page= devolvemos una página con metadatos.
    // Si no, mantenemos el array completo (lo usan el POS y Cuentas Corrientes).
    // ?generico=1 → solo el cliente "Consumidor Final" genérico (lo usa el POS)
    if (searchParams.get('generico')) {
      const generico = await prisma.cliente.findFirst({ where: { empresaId, tipoDoc: '99', nroDoc: '0' } });
      return NextResponse.json(generico);
    }

    const pageParam = searchParams.get('page');
    if (pageParam === null) {
      const clientes = await prisma.cliente.findMany({
        where: { empresaId },
        orderBy: { razonSocial: 'asc' },
      });
      return NextResponse.json(clientes);
    }

    const page = Math.max(1, parseInt(pageParam, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(searchParams.get('pageSize') || '25', 10) || 25));
    const search = (searchParams.get('search') || '').trim();

    // Con texto: busca por palabras en cualquier orden, DNI/CUIT, teléfono y N° de cliente
    let total: number;
    let clientes;
    if (search) {
      const r = await buscarClientes(empresaId, search, { skip: (page - 1) * pageSize, take: pageSize });
      total = r.total;
      const encontrados = await prisma.cliente.findMany({ where: { empresaId, id: { in: r.ids } } });
      const orden = new Map(r.ids.map((id, i) => [id, i]));
      clientes = encontrados.sort((a, b) => (orden.get(a.id) ?? 0) - (orden.get(b.id) ?? 0));
    } else {
      [total, clientes] = await Promise.all([
        prisma.cliente.count({ where: { empresaId } }),
        prisma.cliente.findMany({
          where: { empresaId },
          orderBy: { razonSocial: 'asc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
      ]);
    }

    return NextResponse.json({
      items: clientes,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const empresaId = getTenantId(req);
    const data = await prepararCliente(empresaId, await req.json());
    const cliente = await prisma.cliente.create({ data: { ...data, empresaId, saldoCuentaCorriente: 0 } });
    return NextResponse.json(cliente);
  } catch (error: any) {
    if (error instanceof ErrorCliente) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
