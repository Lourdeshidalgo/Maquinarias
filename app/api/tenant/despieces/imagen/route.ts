import { NextResponse } from 'next/server';
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { prisma } from '@/lib/prisma';
import { getTenantId } from '@/lib/tenant';
import { tieneModuloMaquinaria } from '@/lib/modulos';

// POST /api/tenant/despieces/imagen → token para subir el dibujo (imagen o PDF) de un despiece a Vercel Blob
// (desde el navegador). Solo con el módulo "Maquinaria y repuestos" y para un despiece de la empresa.
export async function POST(request: Request): Promise<NextResponse> {
  const body = (await request.json()) as HandleUploadBody;
  try {
    const empresaId = getTenantId(request);
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (_pathname, clientPayload) => {
        if (!(await tieneModuloMaquinaria(empresaId))) throw new Error('El módulo de maquinaria y repuestos no está habilitado.');
        let despieceId: string | undefined;
        try {
          despieceId = clientPayload ? JSON.parse(clientPayload)?.despieceId : undefined;
        } catch {
          // payload inválido
        }
        const d = despieceId ? await prisma.despiece.findFirst({ where: { id: despieceId, empresaId }, select: { id: true } }) : null;
        if (!d) throw new Error('Despiece no encontrado.');
        return {
          access: 'public',
          allowedContentTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'],
          maximumSizeInBytes: 30 * 1024 * 1024, // 30 MB: alcanza para un PDF de despiece de varias páginas
          tokenPayload: JSON.stringify({ empresaId, despieceId }),
        };
      },
    });
    return NextResponse.json(jsonResponse);
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}
