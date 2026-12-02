import { NextResponse, type NextRequest } from 'next/server';
import { getUserId } from '@/lib/tenant';
import { rutaServicio } from '@/lib/servicio/api';
import { entregarSinCobrar } from '@/lib/servicio/ordenes';

// POST /api/tenant/servicio/ordenes/:id/entregar → "Entregar sin cobrar" (orden terminada, sin seña)
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return rutaServicio(req, async (empresaId) => {
    const { id } = await params;
    await entregarSinCobrar(empresaId, id, getUserId(req));
    return NextResponse.json({ ok: true });
  });
}
