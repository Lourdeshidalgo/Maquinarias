import { NextResponse, type NextRequest } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { rutaServicio } from '@/lib/servicio/api';
import { tieneModuloCostos } from '@/lib/modulos';
import { cargarCotizaciones, cargarReglasMargen, obtenerConfigCostos } from '@/lib/costos-db';
import { filtroBusquedaProducto } from '@/lib/productos-busqueda';
import { opcionesRepuesto, type ContextoPrecios } from '@/lib/servicio/opciones-repuesto';
import { enRojo, ordenarVariantes } from '@/lib/stock/variantes';

const n = (v: { toNumber(): number } | null | undefined) => (v ? v.toNumber() : 0);

// GET /api/tenant/servicio/repuestos?search= → productos del stock y repuestos para
// el presupuesto, con una opción por proveedor (y su precio) cuando hay varios.
// Igual que el Punto de venta: las variantes de un repuesto salen juntas (con "Vender primero"
// por tipo) y lo que no hay va en rojo (se puede presupuestar "a pedir al proveedor").
// Solo muestra precios de venta, nunca costos: lo pueden usar los empleados.
export async function GET(req: NextRequest) {
  return rutaServicio(req, async (empresaId) => {
    const search = (req.nextUrl.searchParams.get('search') || '').trim();
    if (!search) return NextResponse.json({ items: [] });

    const conCostos = await tieneModuloCostos(empresaId);
    const select = {
      id: true, codigo: true, nombre: true, categoria: true, stockActual: true, precioVenta: true, ivaPorcentaje: true,
      margenPorcentaje: true, costoEnvio: true, costoPackaging: true,
      esRepuesto: true, soloCatalogo: true, codigoFabricante: true, marca: true, compatibles: true, ubicacion: true,
      grupoId: true, varianteTipo: true, createdAt: true, grupo: { select: { nombre: true } },
      proveedor: { select: { id: true, nombre: true } },
      // Sin módulo de costos no se abre por proveedor (take: 0 → lista vacía)
      proveedorProductos: {
        where: { activo: true },
        take: conCostos ? undefined : 0,
        select: {
          proveedorId: true, costoLista: true, moneda: true, bonificaciones: true, incluyeIva: true, preferido: true, precioContadoLista: true,
          proveedor: { select: { nombre: true, bonificacionesBase: true, activo: true } },
        },
      },
    } satisfies Prisma.ProductoSelect;
    const [encontrados, ctx] = await Promise.all([
      prisma.producto.findMany({
        where: { empresaId, activo: true, AND: filtroBusquedaProducto(search, { despiece: true }) },
        select,
        // Primero los repuestos (lo que más se usa en el taller), después el resto del stock.
        orderBy: [{ esRepuesto: 'desc' }, { soloCatalogo: 'asc' }, { nombre: 'asc' }],
        take: 15,
      }),
      conCostos ? contextoPrecios(empresaId) : Promise.resolve(null),
    ]);
    // Las demás variantes de los repuestos encontrados (salen todas juntas)
    const idsGrupo = [...new Set(encontrados.map((p) => p.grupoId).filter((g): g is string => !!g))];
    const otras = idsGrupo.length
      ? await prisma.producto.findMany({
          where: { empresaId, activo: true, grupoId: { in: idsGrupo }, id: { notIn: encontrados.map((p) => p.id) } },
          select,
        })
      : [];
    const productos = [...encontrados, ...otras];

    const items = productos.map(({ proveedorProductos, proveedor, precioVenta, ivaPorcentaje, margenPorcentaje, costoEnvio, costoPackaging, stockActual, ...p }) => {
      const vinculos = proveedorProductos
        .filter((v) => v.proveedor.activo)
        .map((v) => ({
          proveedorId: v.proveedorId, proveedor: v.proveedor.nombre, bonificacionesBase: v.proveedor.bonificacionesBase,
          costoLista: n(v.costoLista), moneda: v.moneda, bonificaciones: v.bonificaciones, incluyeIva: v.incluyeIva, preferido: v.preferido,
          precioContadoLista: v.precioContadoLista ? n(v.precioContadoLista) : null,
        }));
      let opciones = opcionesRepuesto(
        {
          precioVenta: n(precioVenta), ivaPorcentaje: n(ivaPorcentaje), margenPorcentaje: margenPorcentaje ? n(margenPorcentaje) : null,
          costoEnvio: n(costoEnvio), costoPackaging: n(costoPackaging), categoria: p.categoria,
        },
        vinculos,
        ctx
      );
      // Sin módulo de costos: si el producto tiene un proveedor asignado en Stock, se muestra igual.
      if (opciones.length === 1 && !opciones[0].proveedorId && proveedor) {
        opciones = [{ ...opciones[0], proveedorId: proveedor.id, proveedor: proveedor.nombre }];
      }
      const { grupo, ...resto } = p;
      return {
        ...resto, grupoNombre: grupo?.nombre ?? null, precioVenta: n(precioVenta), stockActual: n(stockActual), soloCatalogo: p.soloCatalogo,
        rojo: enRojo({ stockActual, soloCatalogo: p.soloCatalogo }), opciones,
      };
    });

    // Orden de salida: el de la búsqueda, con las variantes de cada repuesto juntas y ordenadas.
    const ordenados: (typeof items[number] & { tipo?: string; venderPrimero?: boolean })[] = [];
    const gruposYa = new Set<string>();
    for (const it of items.slice(0, encontrados.length)) {
      if (!it.grupoId) { ordenados.push(it); continue; }
      if (gruposYa.has(it.grupoId)) continue;
      gruposYa.add(it.grupoId);
      ordenados.push(...ordenarVariantes(items.filter((x) => x.grupoId === it.grupoId)));
    }
    return NextResponse.json({ items: ordenados });
  });
}

async function contextoPrecios(empresaId: string): Promise<ContextoPrecios> {
  const [config, reglas, cotizaciones] = await Promise.all([
    obtenerConfigCostos(empresaId),
    cargarReglasMargen(empresaId),
    cargarCotizaciones(empresaId),
  ]);
  return { ivaEnCosto: config.ivaEnCosto, redondeo: config.redondeo, reglas, cotizaciones };
}
