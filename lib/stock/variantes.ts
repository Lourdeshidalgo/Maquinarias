// Reglas de Stock y variantes del módulo "Maquinaria y repuestos" (sin base de datos, para probarlas).
//
// - Rojo: no hay (stock ≤ 0) o es solo de catálogo (lo vende el proveedor, no está en el local).
// - Variantes: versiones del mismo repuesto con su propio stock y precio. Dentro de cada tipo
//   (Original, Genérico…) se vende primero la más barata con stock. La regla no mezcla tipos:
//   ahí elige el cliente. "Más barata" es por precio de venta (lo que paga el cliente).

export const TIPOS_VARIANTE_SUGERIDOS = ['Original', 'Genérico', 'Alternativo'] as const;
export const SIN_TIPO = 'Sin tipo';

type Numero = number | string | { toNumber(): number };
const num = (v: Numero | null | undefined) =>
  v == null ? 0 : typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) || 0 : v.toNumber();

export type ParaRojo = { stockActual: Numero; soloCatalogo?: boolean | null };

/** true si el producto se muestra en rojo: no hay stock o es solo de catálogo. */
export function enRojo(p: ParaRojo): boolean {
  return !!p.soloCatalogo || num(p.stockActual) <= 0;
}

export type VarianteBase = { id: string; precioVenta: Numero; varianteTipo?: string | null } & ParaRojo;

const tipoDe = (v: { varianteTipo?: string | null }) => v.varianteTipo?.trim() || SIN_TIPO;

/** Orden de los tipos: los sugeridos primero, después los demás por nombre y "Sin tipo" al final. */
function ordenTipo(t: string) {
  const i = (TIPOS_VARIANTE_SUGERIDOS as readonly string[]).indexOf(t);
  if (i >= 0) return `0${i}`;
  if (t === SIN_TIPO) return '2';
  return `1${t.toLowerCase()}`;
}

export type VarianteOrdenada<T> = T & { tipo: string; venderPrimero: boolean; rojo: boolean };

/**
 * Ordena las variantes de un repuesto: por tipo y, dentro de cada tipo, primero las que hay
 * (de la más barata a la más cara) y después las que no. La primera con stock de cada tipo
 * lleva "venderPrimero".
 */
export function ordenarVariantes<T extends VarianteBase>(variantes: T[]): VarianteOrdenada<T>[] {
  const conDatos = variantes.map((v) => ({ ...v, tipo: tipoDe(v), rojo: enRojo(v), venderPrimero: false }));
  conDatos.sort(
    (a, b) =>
      ordenTipo(a.tipo).localeCompare(ordenTipo(b.tipo)) ||
      Number(a.rojo) - Number(b.rojo) ||
      num(a.precioVenta) - num(b.precioVenta)
  );
  const yaMarcado = new Set<string>();
  for (const v of conDatos) {
    if (!v.rojo && !yaMarcado.has(v.tipo)) {
      v.venderPrimero = true;
      yaMarcado.add(v.tipo);
    }
  }
  return conDatos;
}

/**
 * Si se elige una variante más cara mientras hay otra más barata del mismo tipo con stock,
 * devuelve esa (para avisar; no se bloquea la venta). Si no, null.
 */
export function masBarataConStock<T extends VarianteBase>(variantes: T[], elegidaId: string): T | null {
  const elegida = variantes.find((v) => v.id === elegidaId);
  if (!elegida) return null;
  const tipo = tipoDe(elegida);
  let mejor: T | null = null;
  for (const v of variantes) {
    if (v.id === elegidaId || tipoDe(v) !== tipo || enRojo(v)) continue;
    if (num(v.precioVenta) >= num(elegida.precioVenta)) continue;
    if (!mejor || num(v.precioVenta) < num(mejor.precioVenta)) mejor = v;
  }
  return mejor;
}

/**
 * Precio del repuesto madre en el catálogo para clientes: el de la variante disponible más
 * barata; si ninguna tiene stock, la más barata y "A pedido".
 */
export function precioMadre<T extends VarianteBase>(variantes: T[]): { variante: T; disponible: boolean } | null {
  if (!variantes.length) return null;
  const porPrecio = [...variantes].sort((a, b) => num(a.precioVenta) - num(b.precioVenta));
  const disponible = porPrecio.find((v) => !enRojo(v));
  return disponible ? { variante: disponible, disponible: true } : { variante: porPrecio[0], disponible: false };
}

/** Stock total del madre (suma de las variantes que están en Stock). */
export function stockTotal(variantes: ParaRojo[]): number {
  return Math.round(variantes.filter((v) => !v.soloCatalogo).reduce((a, v) => a + Math.max(0, num(v.stockActual)), 0) * 1000) / 1000;
}
