import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { buildAfipQrUrl, getTipoComprobanteCodigo } from '@/lib/afipQr';
import { getTenantId } from '@/lib/tenant';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const empresaId = getTenantId(req);

    const venta = await prisma.venta.findFirst({
      where: {
        id,
        empresaId,
      },
      include: {
        cliente: true,
        items: true,
        // Cobro de una orden de servicio con seña: el comprobante muestra la seña y el saldo pagado
        ordenServicio: { select: { numero: true, senaMonto: true, senaFormaPago: true } },
        empresa: {
          include: {
            configAfip: true,
          },
        },
      },
    });

    if (!venta) {
      return NextResponse.json({ error: 'Comprobante no encontrado.' }, { status: 404 });
    }

    let qrUrl: string | null = null;
    const tipoCmpCodigo = getTipoComprobanteCodigo(venta.tipoComprobante);
    // El QR solo tiene sentido para comprobantes con CAE real de AFIP: en modo
    // demo el CAE es un texto simulado (ej. "DEMO482910573921"), no un
    // comprobante autorizado de verdad.
    if (venta.estado !== 'DEMO' && venta.cae && tipoCmpCodigo !== null) {
      qrUrl = buildAfipQrUrl({
        fecha: venta.createdAt,
        cuitEmisor: venta.empresa.configAfip?.cuit || venta.empresa.cuit,
        puntoVenta: venta.puntoVenta,
        tipoComprobanteCodigo: tipoCmpCodigo,
        numeroComprobante: venta.numeroComprobante,
        importeTotal: Number(venta.total),
        tipoDocReceptor: venta.cliente.tipoDoc,
        nroDocReceptor: venta.cliente.nroDoc,
        cae: venta.cae,
      });
    }

    return NextResponse.json({ ...venta, qrUrl });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
}
