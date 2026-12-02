import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getTenantId } from '@/lib/tenant';
import { bloquearSinModuloMaquinaria } from '@/lib/modulos';
import { ErrorGrupo, agrupar, sacarDelGrupo } from '@/lib/stock/grupos';

// Variantes de repuestos (módulo "Maquinaria y repuestos").
// POST   { productoId, conProductoId } → "Agrupar con…"
// DELETE ?productoId=                  → "Sacar del grupo"
// PATCH  { grupoId, nombre }           → nombre del repuesto madre
// "Agregar variante" es el alta de producto con varianteDe (POST /api/tenant/productos).

async function ruta(req: NextRequest, handler: (empresaId: string) => Promise<NextResponse>) {
  try {
    const empresaId = getTenantId(req);
    const bloqueo = await bloquearSinModuloMaquinaria(empresaId);
    if (bloqueo) return bloqueo;
    return await handler(empresaId);
  } catch (error) {
    if (error instanceof ErrorGrupo) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error('Variantes:', error);
    return NextResponse.json({ error: (error as Error).message || 'Error inesperado.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  return ruta(req, async (empresaId) => {
    const { productoId, conProductoId } = await req.json();
    const grupoId = await prisma.$transaction((tx) => agrupar(tx, empresaId, String(productoId || ''), String(conProductoId || '')));
    return NextResponse.json({ grupoId });
  });
}

export async function DELETE(req: NextRequest) {
  return ruta(req, async (empresaId) => {
    const productoId = req.nextUrl.searchParams.get('productoId') || '';
    await prisma.$transaction((tx) => sacarDelGrupo(tx, empresaId, productoId));
    return NextResponse.json({ ok: true });
  });
}

export async function PATCH(req: NextRequest) {
  return ruta(req, async (empresaId) => {
    const { grupoId, nombre } = await req.json();
    const n = typeof nombre === 'string' ? nombre.trim().slice(0, 250) : '';
    if (!n) return NextResponse.json({ error: 'Indicá el nombre del repuesto.' }, { status: 400 });
    const r = await prisma.repuestoGrupo.updateMany({ where: { id: String(grupoId || ''), empresaId }, data: { nombre: n } });
    if (r.count !== 1) return NextResponse.json({ error: 'Repuesto no encontrado.' }, { status: 404 });
    return NextResponse.json({ ok: true });
  });
}
