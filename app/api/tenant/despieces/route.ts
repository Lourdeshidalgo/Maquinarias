import { NextResponse, type NextRequest } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { ErrorDespiece, productoDeEmpresa, rutaDespiece, texto } from '@/lib/despieces/api';

// GET  /api/tenant/despieces?search=  → despieces (por marca y modelo), con cuántas piezas tienen
// POST /api/tenant/despieces { marca, modelo, productoId?, notas? } → crea uno vacío
export async function GET(req: NextRequest) {
  return rutaDespiece(req, async (empresaId) => {
    const search = (req.nextUrl.searchParams.get('search') || '').trim();
    const palabras = search.split(/\s+/).filter(Boolean).slice(0, 6);
    const where: Prisma.DespieceWhereInput = {
      empresaId,
      AND: palabras.map((w) => ({
        OR: [{ marca: { contains: w, mode: 'insensitive' } }, { modelo: { contains: w, mode: 'insensitive' } }],
      })),
    };
    const despieces = await prisma.despiece.findMany({
      where,
      select: {
        id: true, marca: true, modelo: true, imagenUrl: true, updatedAt: true,
        producto: { select: { id: true, codigo: true, nombre: true } },
        _count: { select: { items: true } },
      },
      orderBy: [{ marca: 'asc' }, { modelo: 'asc' }],
      take: 200,
    });
    return NextResponse.json({ items: despieces.map(({ _count, ...d }) => ({ ...d, piezas: _count.items })) });
  });
}

export async function POST(req: NextRequest) {
  return rutaDespiece(req, async (empresaId) => {
    const body = await req.json();
    const marca = texto(body.marca, 100);
    const modelo = texto(body.modelo, 100);
    if (!marca || !modelo) throw new ErrorDespiece('Indicá la marca y el modelo.');
    const productoId = await productoDeEmpresa(empresaId, body.productoId);
    const d = await prisma.despiece.create({
      data: { empresaId, marca, modelo, productoId, notas: texto(body.notas, 4000) },
      select: { id: true },
    });
    return NextResponse.json(d);
  });
}
