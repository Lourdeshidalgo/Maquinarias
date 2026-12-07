import { randomUUID } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ErrorDespiece, productoDeEmpresa, rutaDespiece, texto } from '@/lib/despieces/api';
import { enRojo, ordenarVariantes } from '@/lib/stock/variantes';

type Params = { params: Promise<{ id: string }> };
const n = (v: { toNumber(): number }) => v.toNumber();

const PRODUCTO = {
  id: true, codigo: true, nombre: true, stockActual: true, precioVenta: true, ubicacion: true, soloCatalogo: true,
  grupoId: true, varianteTipo: true, activo: true, createdAt: true,
} as const;

async function despieceDeEmpresa(empresaId: string, id: string) {
  const d = await prisma.despiece.findFirst({ where: { id, empresaId }, select: { id: true } });
  if (!d) throw new ErrorDespiece('Despiece no encontrado.');
  return d;
}

// GET /api/tenant/despieces/:id → ficha: dibujo y piezas, con stock (rojo), precio y ubicación del
// producto vinculado; si tiene variantes, las del grupo; y las alternativas cargadas a mano.
export async function GET(req: NextRequest, { params }: Params) {
  return rutaDespiece(req, async (empresaId) => {
    const { id } = await params;
    const d = await prisma.despiece.findFirst({
      where: { id, empresaId },
      include: {
        producto: { select: { id: true, codigo: true, nombre: true } },
        items: {
          orderBy: [{ orden: 'asc' }],
          include: { producto: { select: PRODUCTO }, alternativas: { orderBy: { orden: 'asc' }, include: { producto: { select: PRODUCTO } } } },
        },
      },
    });
    if (!d) return NextResponse.json({ error: 'Despiece no encontrado.' }, { status: 404 });

    const idsGrupo = [...new Set(d.items.map((i) => i.producto?.grupoId).filter((g): g is string => !!g))];
    const variantes = idsGrupo.length
      ? await prisma.producto.findMany({ where: { empresaId, activo: true, grupoId: { in: idsGrupo } }, select: PRODUCTO })
      : [];
    const plano = (p: (typeof variantes)[number]) => ({
      id: p.id, codigo: p.codigo, nombre: p.nombre, stockActual: n(p.stockActual), precioVenta: n(p.precioVenta),
      ubicacion: p.ubicacion, soloCatalogo: p.soloCatalogo, grupoId: p.grupoId, varianteTipo: p.varianteTipo, createdAt: p.createdAt, rojo: enRojo(p),
    });

    return NextResponse.json({
      despiece: {
        id: d.id, marca: d.marca, modelo: d.modelo, imagenUrl: d.imagenUrl, notas: d.notas, producto: d.producto,
        items: d.items.map((i) => ({
          id: i.id, posicion: i.posicion, descripcion: i.descripcion, cantidad: n(i.cantidad), nota: i.nota,
          producto: i.producto && i.producto.activo ? plano(i.producto) : null,
          variantes: i.producto?.grupoId
            ? ordenarVariantes(variantes.filter((v) => v.grupoId === i.producto!.grupoId).map(plano))
            : [],
          alternativas: i.alternativas.filter((a) => a.producto.activo).map((a) => plano(a.producto)),
        })),
      },
    });
  });
}

// PATCH /api/tenant/despieces/:id { marca?, modelo?, productoId?, imagenUrl?, notas?, items? }
// Cada pieza puede traer alternativas: [productoId, …] (repuestos que sirven en su lugar).
// items: la lista completa de piezas en orden (agregar, editar, reordenar y borrar se guardan así).
export async function PATCH(req: NextRequest, { params }: Params) {
  return rutaDespiece(req, async (empresaId) => {
    const { id } = await params;
    await despieceDeEmpresa(empresaId, id);
    const body = await req.json();

    const data: Record<string, unknown> = {};
    if (body.marca !== undefined) {
      data.marca = texto(body.marca, 100);
      if (!data.marca) throw new ErrorDespiece('Indicá la marca.');
    }
    if (body.modelo !== undefined) {
      data.modelo = texto(body.modelo, 100);
      if (!data.modelo) throw new ErrorDespiece('Indicá el modelo.');
    }
    if (body.productoId !== undefined) data.productoId = await productoDeEmpresa(empresaId, body.productoId);
    if (body.imagenUrl !== undefined) data.imagenUrl = texto(body.imagenUrl, 1000);
    if (body.notas !== undefined) data.notas = texto(body.notas, 4000);

    let items: { id: string; posicion: string | null; productoId: string | null; descripcion: string; cantidad: number; nota: string | null; orden: number; alternativas: string[] }[] | null = null;
    if (Array.isArray(body.items)) {
      const ids = (body.items as { productoId?: unknown; alternativas?: unknown }[])
        .flatMap((i) => [i.productoId, ...(Array.isArray(i.alternativas) ? i.alternativas : [])])
        .filter(Boolean).map(String);
      const validos = new Set(
        (await prisma.producto.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true } })).map((p) => p.id)
      );
      items = (body.items as Record<string, unknown>[]).slice(0, 1000).map((i, orden) => {
        const productoId = i.productoId && validos.has(String(i.productoId)) ? String(i.productoId) : null;
        const descripcion = texto(i.descripcion, 250);
        if (!descripcion) throw new ErrorDespiece('Cada pieza necesita una descripción.');
        const cantidad = parseFloat(String(i.cantidad ?? '1').replace(',', '.'));
        if (!Number.isFinite(cantidad) || cantidad <= 0) throw new ErrorDespiece(`Revisá la cantidad de «${descripcion}».`);
        // Alternativas: productos de la empresa, sin repetir y distintos del repuesto de la pieza
        const alternativas = [...new Set((Array.isArray(i.alternativas) ? i.alternativas : []).map(String))]
          .filter((a) => validos.has(a) && a !== productoId)
          .slice(0, 30);
        return { id: randomUUID(), posicion: texto(i.posicion, 20), productoId, descripcion, cantidad, nota: texto(i.nota, 500), orden, alternativas };
      });
    }

    await prisma.$transaction(async (tx) => {
      await tx.despiece.update({ where: { id }, data });
      if (items) {
        await tx.despieceItem.deleteMany({ where: { despieceId: id } });
        if (items.length) {
          await tx.despieceItem.createMany({ data: items.map((i) => ({ id: i.id, posicion: i.posicion, productoId: i.productoId, descripcion: i.descripcion, cantidad: i.cantidad, nota: i.nota, orden: i.orden, despieceId: id })) });
          const alternativas = items.flatMap((i) => i.alternativas.map((productoId, orden) => ({ itemId: i.id, productoId, orden })));
          if (alternativas.length) await tx.despieceAlternativa.createMany({ data: alternativas });
        }
      }
    });
    return NextResponse.json({ ok: true });
  });
}

// DELETE /api/tenant/despieces/:id → borra el despiece (no toca los productos)
export async function DELETE(req: NextRequest, { params }: Params) {
  return rutaDespiece(req, async (empresaId) => {
    const { id } = await params;
    await despieceDeEmpresa(empresaId, id);
    await prisma.despiece.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  });
}
