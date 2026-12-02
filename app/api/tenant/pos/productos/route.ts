import { NextResponse, type NextRequest } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getTenantId } from '@/lib/tenant';
import { tieneModuloMaquinaria } from '@/lib/modulos';
import { filtroBusquedaProducto } from '@/lib/productos-busqueda';
import { armarFilas, gruposPorId, renglonesDePagina } from '@/lib/stock/listado';
import { enRojo, ordenarVariantes } from '@/lib/stock/variantes';

// Búsqueda del Punto de venta, en el servidor (con las listas de muchos proveedores son miles de productos).
//
// GET ?search=&page=  → renglones de la página. Busca como Stock: nombre, código, códigos
//                       alternativos, N° de parte, marca, compatibles y ubicación, varias palabras
//                       en cualquier orden. Para todas las empresas.
//   - Sin el módulo "Maquinaria y repuestos": solo lo que tiene stock (como antes).
//   - Con el módulo: también lo que está en rojo (sin stock o solo de catálogo), las variantes
//     juntas bajo su repuesto madre y la búsqueda por despiece.
// GET ?codigo=        → coincidencias exactas por código o código alternativo (escáner).
// GET ?id=            → un producto ("Agregar a la venta" desde el despiece), con el mismo formato.

const POR_PAGINA = 24;

const SELECT = {
  id: true, codigo: true, nombre: true, categoria: true, unidad: true, precioVenta: true, precioLista: true, ivaPorcentaje: true,
  stockActual: true, talles: true, imagenUrl: true, costoActualizadoAt: true, soloCatalogo: true,
  codigoFabricante: true, ubicacion: true, grupoId: true, varianteTipo: true, createdAt: true,
  codigos: { select: { id: true, codigo: true } },
} satisfies Prisma.ProductoSelect;
type Producto = Prisma.ProductoGetPayload<{ select: typeof SELECT }>;

// Mismos tipos que devolvía /api/tenant/productos al POS (Decimal → string en el JSON).
const paraJson = (p: Producto) => ({ ...p, precioVenta: p.precioVenta.toString(), precioLista: p.precioLista?.toString() ?? null, ivaPorcentaje: p.ivaPorcentaje.toString(), stockActual: p.stockActual.toString() });

export async function GET(req: NextRequest) {
  try {
    const empresaId = getTenantId(req);
    const q = req.nextUrl.searchParams;
    const conModulo = await tieneModuloMaquinaria(empresaId);

    // Escáner: coincidencia exacta (código principal o alternativo), nunca "contiene".
    const codigo = (q.get('codigo') || '').trim();
    const id = (q.get('id') || '').trim();
    if (codigo || id) {
      const where: Prisma.ProductoWhereInput = {
        empresaId, activo: true,
        ...(conModulo ? {} : { soloCatalogo: false }),
        ...(id ? { id } : { OR: [{ codigo }, { codigos: { some: { codigo } } }] }),
      };
      const coincidencias = await prisma.producto.findMany({ where, select: SELECT, orderBy: { nombre: 'asc' }, take: 20 });
      // Con variantes, se mandan las del grupo para avisar si hay una más barata con stock.
      const idsGrupo = [...new Set(coincidencias.map((p) => p.grupoId).filter((g): g is string => !!g))];
      const variantes = conModulo && idsGrupo.length
        ? await prisma.producto.findMany({ where: { empresaId, activo: true, grupoId: { in: idsGrupo } }, select: SELECT })
        : [];
      return NextResponse.json({
        conModulo,
        coincidencias: ordenarVariantes(coincidencias.map((p) => ({ ...paraJson(p), rojo: enRojo(p) }))),
        variantes: Object.fromEntries(idsGrupo.map((g) => [g, ordenarVariantes(variantes.filter((v) => v.grupoId === g).map(paraJson))])),
      });
    }

    const page = Math.max(1, parseInt(q.get('page') || '1', 10) || 1);
    const search = (q.get('search') || '').trim();
    const where: Prisma.ProductoWhereInput = conModulo
      ? { empresaId, activo: true }
      : { empresaId, activo: true, soloCatalogo: false, stockActual: { gt: 0 } };
    if (search) where.AND = filtroBusquedaProducto(search, { despiece: conModulo });

    if (!conModulo) {
      const [total, productos] = await Promise.all([
        prisma.producto.count({ where }),
        prisma.producto.findMany({ where, select: SELECT, orderBy: { nombre: 'asc' }, skip: (page - 1) * POR_PAGINA, take: POR_PAGINA }),
      ]);
      return NextResponse.json({
        conModulo,
        filas: productos.map((p) => ({ tipo: 'producto', producto: { ...paraJson(p), rojo: false } })),
        total,
        page,
        totalPages: Math.max(1, Math.ceil(total / POR_PAGINA)),
      });
    }

    const r = await renglonesDePagina(prisma, where, page, POR_PAGINA);
    const [productos, grupos] = await Promise.all([
      prisma.producto.findMany({
        where: { empresaId, activo: true, OR: [{ id: { in: r.idsSueltos } }, { grupoId: { in: r.idsGrupo } }] },
        select: SELECT,
        orderBy: { nombre: 'asc' },
      }),
      gruposPorId(prisma, empresaId, r.idsGrupo),
    ]);
    return NextResponse.json({
      conModulo,
      filas: armarFilas(r.pagina, productos.map(paraJson), grupos),
      total: r.total,
      page,
      totalPages: r.totalPages,
    });
  } catch (error) {
    console.error('Búsqueda del POS:', error);
    return NextResponse.json({ error: (error as Error).message || 'Error inesperado.' }, { status: 500 });
  }
}
