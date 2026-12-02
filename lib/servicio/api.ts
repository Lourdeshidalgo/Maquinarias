import { NextResponse, type NextRequest } from 'next/server';
import { getTenantId } from '@/lib/tenant';
import { ErrorServicio } from '@/lib/servicio/ordenes';
import { bloquearSinModuloMaquinaria } from '@/lib/modulos';

// Envoltorio de las rutas de servicio técnico: empresa activa, módulo "Maquinaria y
// repuestos" habilitado (todas las rutas de /api/tenant/servicio pasan por acá) y errores claros.
export async function rutaServicio(req: NextRequest, handler: (empresaId: string) => Promise<NextResponse>) {
  try {
    const empresaId = getTenantId(req);
    const bloqueo = await bloquearSinModuloMaquinaria(empresaId);
    if (bloqueo) return bloqueo;
    return await handler(empresaId);
  } catch (error) {
    if (error instanceof ErrorServicio) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error('Servicio técnico:', error);
    return NextResponse.json({ error: (error as Error).message || 'Error inesperado.' }, { status: 500 });
  }
}
