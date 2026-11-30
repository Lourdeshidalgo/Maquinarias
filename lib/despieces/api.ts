import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getTenantId } from '@/lib/tenant';
import { bloquearSinModuloMaquinaria } from '@/lib/modulos';

// Envoltorio de las rutas de despieces: empresa activa, módulo "Maquinaria y repuestos" y errores claros.

export class ErrorDespiece extends Error {}

export async function rutaDespiece(req: NextRequest, handler: (empresaId: string) => Promise<NextResponse>) {
  try {
    const empresaId = getTenantId(req);
    const bloqueo = await bloquearSinModuloMaquinaria(empresaId);
    if (bloqueo) return bloqueo;
    return await handler(empresaId);
  } catch (error) {
    if (error instanceof ErrorDespiece) return NextResponse.json({ error: error.message }, { status: 400 });
    if ((error as { code?: string }).code === 'P2002') {
      return NextResponse.json({ error: 'Ya hay un despiece de esa marca y modelo.' }, { status: 400 });
    }
    console.error('Despieces:', error);
    return NextResponse.json({ error: (error as Error).message || 'Error inesperado.' }, { status: 500 });
  }
}

export const texto = (v: unknown, max: number) => {
  const s = typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim();
  return s ? s.slice(0, max) : null;
};

/** Producto de la empresa (la máquina del despiece), o null si no se indicó. */
export async function productoDeEmpresa(empresaId: string, id: unknown): Promise<string | null> {
  if (!id) return null;
  const p = await prisma.producto.findFirst({ where: { id: String(id), empresaId }, select: { id: true } });
  if (!p) throw new ErrorDespiece('Producto no encontrado.');
  return p.id;
}
