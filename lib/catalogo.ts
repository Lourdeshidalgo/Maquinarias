import { precioMadre } from './stock/variantes.ts';

// Catálogo de productos: lo que hay en Stock + lo que venden los proveedores (productos
// "solo de catálogo", que entran desde las listas importadas y no están en Stock ni en el POS).

export type EstadoCatalogo = 'stock' | 'sin-stock' | 'lista';

/** ● En stock · ○ Sin stock (está en Stock con 0) · ◇ Solo en la lista del proveedor. */
export function estadoCatalogo(p: { soloCatalogo: boolean; stockActual: number }): EstadoCatalogo {
  if (p.soloCatalogo) return 'lista';
  return p.stockActual > 0 ? 'stock' : 'sin-stock';
}

/** Cantidad para pasar a Stock o cargar: 0 o más ("2,5" → 2.5, vacío → 0). null si no es válida. */
export function cantidadValida(v: unknown): number | null {
  const s = String(v ?? '').trim().replace(',', '.');
  if (s === '') return 0;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 && n < 1e6 ? n : null;
}

/** Producto como lo devuelve el catálogo, con lo justo para exportarlo. */
export type ProductoExportar = {
  codigo: string; nombre: string; categoria: string | null; marca: string | null;
  precioVenta: number; precioCredito: number;
  precioLista?: number | null; // precio de lista propio (el que cobra el POS con tarjeta/transferencia)
  lista: { precioContado: number | null; precioTarjeta: number | null } | null;
};

/**
 * Precios para el cliente. Si el producto tiene precio de lista propio, son los mismos que cobra el
 * Punto de venta (efectivo y lista). Si no, los que trae la lista del proveedor o los del sistema.
 */
export function preciosParaCliente(it: ProductoExportar): { efectivo: number; tarjeta: number } {
  if (it.precioLista && it.precioLista > 0) return { efectivo: it.precioVenta, tarjeta: it.precioLista };
  return { efectivo: it.lista?.precioContado ?? it.precioVenta, tarjeta: it.lista?.precioTarjeta ?? it.precioCredito };
}
export type FilaExportar = { codigo: string; nombre: string; efectivo: number; tarjeta: number };
export type GrupoExportar = { categoria: string; filas: FilaExportar[] };

/**
 * Catálogo para mandar a un cliente: por categoría, con el precio en efectivo y con tarjeta
 * (los mismos que muestra la pantalla "Como el Excel"). Sin costos ni proveedores.
 */
export function gruposParaExportar(items: ProductoExportar[]): GrupoExportar[] {
  const grupos = new Map<string, FilaExportar[]>();
  for (const it of items) {
    const categoria = (it.categoria || '').trim() || 'Otros';
    const { efectivo, tarjeta } = preciosParaCliente(it);
    if (!(efectivo > 0)) continue; // sin precio no se manda
    const nombre = it.marca && !it.nombre.toLowerCase().includes(it.marca.toLowerCase()) ? `${it.nombre} (${it.marca})` : it.nombre;
    if (!grupos.has(categoria)) grupos.set(categoria, []);
    grupos.get(categoria)!.push({ codigo: it.codigo, nombre, efectivo, tarjeta });
  }
  return [...grupos.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'es'))
    .map(([categoria, filas]) => ({ categoria, filas: filas.sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true })) }));
}

/** Nombre del archivo: "Catalogo Molux 24-11-2026.pdf" (sin caracteres raros). */
export function nombreArchivoCatalogo(empresa: string | null, fecha: Date, extension: 'pdf' | 'xlsx', filtro?: string): string {
  const limpio = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\s-]/g, '').replace(/\s+/g, ' ').trim();
  const d = `${String(fecha.getDate()).padStart(2, '0')}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${fecha.getFullYear()}`;
  return [ 'Catalogo', empresa ? limpio(empresa) : '', filtro ? limpio(filtro) : '', d ].filter(Boolean).join(' ') + `.${extension}`;
}

// ─── Catálogo para clientes (PDF con fotos, módulo "Maquinaria y repuestos") ─────────────────

/** Producto del catálogo con lo que hace falta para la tarjeta del PDF. */
export type ProductoTarjeta = ProductoExportar & {
  imagenUrl: string | null;
  stockActual: number;
  soloCatalogo: boolean;
  createdAt?: Date | string | null;
  grupo?: { id: string; nombre: string; imagenUrl: string | null } | null;
};
/** Tarjeta para el cliente: sin costos, sin proveedores y sin cantidades. */
export type Tarjeta = { codigo: string; nombre: string; efectivo: number; tarjeta: number; imagenUrl: string | null; disponible: boolean };
export type GrupoTarjetas = { categoria: string; tarjetas: Tarjeta[] };

/** Máximo de productos para armar el PDF con fotos (uno más grande no se puede mandar por WhatsApp). */
export const MAX_TARJETAS_PDF = 300;

/**
 * Tarjetas del catálogo para clientes, por categoría. Cada repuesto con variantes es una sola
 * tarjeta con el precio de la variante que se vende primero (la que está desde antes con stock;
 * si ninguna hay, la más barata y "A pedido"). Cada tarjeta dice "Disponible" o "A pedido".
 */
export function tarjetasParaClientes(items: ProductoTarjeta[]): GrupoTarjetas[] {
  const precios = preciosParaCliente;
  const disponible = (it: ProductoTarjeta) => !it.soloCatalogo && it.stockActual > 0;
  const conNombre = (it: ProductoTarjeta, nombre: string) =>
    it.marca && !nombre.toLowerCase().includes(it.marca.toLowerCase()) ? `${nombre} (${it.marca})` : nombre;

  const sueltos: ProductoTarjeta[] = [];
  const porGrupo = new Map<string, ProductoTarjeta[]>();
  for (const it of items) {
    if (!(precios(it).efectivo > 0)) continue; // sin precio no se manda
    if (it.grupo) {
      if (!porGrupo.has(it.grupo.id)) porGrupo.set(it.grupo.id, []);
      porGrupo.get(it.grupo.id)!.push(it);
    } else sueltos.push(it);
  }

  const tarjetas: { categoria: string; t: Tarjeta }[] = sueltos.map((it) => ({
    categoria: (it.categoria || '').trim() || 'Otros',
    t: { codigo: it.codigo, nombre: conNombre(it, it.nombre), ...precios(it), imagenUrl: it.imagenUrl, disponible: disponible(it) },
  }));
  for (const variantes of porGrupo.values()) {
    // Misma regla que el madre en Stock (se vende primero la más vieja), con el precio en efectivo.
    const madre = precioMadre(variantes.map((v) => ({ ...v, id: v.codigo, precioVenta: precios(v).efectivo, variante: v })))!;
    const elegida = madre.variante.variante;
    const grupo = elegida.grupo!;
    tarjetas.push({
      categoria: (elegida.categoria || '').trim() || 'Otros',
      t: {
        codigo: elegida.codigo,
        nombre: grupo.nombre,
        ...precios(elegida),
        imagenUrl: grupo.imagenUrl ?? elegida.imagenUrl ?? variantes.find((v) => v.imagenUrl)?.imagenUrl ?? null,
        disponible: disponible(elegida),
      },
    });
  }

  const grupos = new Map<string, Tarjeta[]>();
  for (const { categoria, t } of tarjetas) {
    if (!grupos.has(categoria)) grupos.set(categoria, []);
    grupos.get(categoria)!.push(t);
  }
  return [...grupos.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'es'))
    .map(([categoria, ts]) => ({ categoria, tarjetas: ts.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) }));
}
