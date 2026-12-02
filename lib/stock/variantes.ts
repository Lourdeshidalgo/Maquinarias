// Reglas de Stock y variantes del módulo "Maquinaria y repuestos" (sin base de datos, para probarlas).
//
// - Rojo: no hay (stock ≤ 0) o es solo de catálogo (lo vende el proveedor, no está en el local).
// - Variantes: versiones del mismo repuesto con su propio stock y precio. Se vende primero la que
//   está desde antes (la más vieja con stock), sin importar el precio ni el tipo. Hay una sola
//   "Vender primero" por repuesto; cuando se termina, pasa a la siguiente más vieja con stock.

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

export type VarianteBase = {
  id: string;
  precioVenta: Numero;
  varianteTipo?: string | null;
  createdAt?: Date | string | null; // desde cuándo está (para vender primero lo más viejo)
} & ParaRojo;

const tipoDe = (v: { varianteTipo?: string | null }) => v.varianteTipo?.trim() || SIN_TIPO;
const fecha = (v: { createdAt?: Date | string | null }) => (v.createdAt ? new Date(v.createdAt).getTime() : 0);

export type VarianteOrdenada<T> = T & { tipo: string; venderPrimero: boolean; rojo: boolean };

/**
 * Ordena las variantes de un repuesto: primero la que hay que vender (la más vieja con stock),
 * después las demás con stock (de la más vieja a la más nueva) y al final las que no hay.
 */
export function ordenarVariantes<T extends VarianteBase>(variantes: T[]): VarianteOrdenada<T>[] {
  const conDatos = variantes.map((v) => ({ ...v, tipo: tipoDe(v), rojo: enRojo(v), venderPrimero: false }));
  conDatos.sort((a, b) => Number(a.rojo) - Number(b.rojo) || fecha(a) - fecha(b) || num(a.precioVenta) - num(b.precioVenta));
  if (conDatos[0] && !conDatos[0].rojo) conDatos[0].venderPrimero = true;
  return conDatos;
}

/** La variante que hay que vender primero (la más vieja con stock), o null si ninguna hay. */
export function venderPrimero<T extends VarianteBase>(variantes: T[]): T | null {
  const v = ordenarVariantes(variantes)[0];
  return v && v.venderPrimero ? (variantes.find((x) => x.id === v.id) ?? null) : null;
}

/**
 * Si se elige una variante mientras otra que está desde antes tiene stock, devuelve esa
 * (para avisar; no se bloquea la venta). Si no, null.
 */
export function anteriorConStock<T extends VarianteBase>(variantes: T[], elegidaId: string): T | null {
  const primera = venderPrimero(variantes);
  return primera && primera.id !== elegidaId ? primera : null;
}

/**
 * Precio del repuesto madre en el catálogo para clientes: el de la variante que se vende
 * primero; si ninguna tiene stock, la más barata y "A pedido".
 */
export function precioMadre<T extends VarianteBase>(variantes: T[]): { variante: T; disponible: boolean } | null {
  if (!variantes.length) return null;
  const primera = venderPrimero(variantes);
  if (primera) return { variante: primera, disponible: true };
  const porPrecio = [...variantes].sort((a, b) => num(a.precioVenta) - num(b.precioVenta));
  return { variante: porPrecio[0], disponible: false };
}

/** Stock total del madre (suma de las variantes que están en Stock). */
export function stockTotal(variantes: ParaRojo[]): number {
  return Math.round(variantes.filter((v) => !v.soloCatalogo).reduce((a, v) => a + Math.max(0, num(v.stockActual)), 0) * 1000) / 1000;
}
