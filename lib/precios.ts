// Precio en efectivo y precio de lista. El precio de venta de siempre (precioVenta) es el de
// efectivo; si el producto tiene precio de lista, se cobra ese con cualquier otra forma de pago.
// Sin base de datos, para probarlo y usarlo igual en el Punto de venta y en el servidor.

export const FORMA_EFECTIVO = 'Efectivo';

/** ¿Con esta forma de pago se cobra el precio de lista? (todo lo que no es efectivo) */
export const cobraPrecioLista = (formaPago: string | null | undefined) => (formaPago || FORMA_EFECTIVO) !== FORMA_EFECTIVO;

type ConPrecios = { precioVenta: unknown; precioLista?: unknown };
const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));

/** Precio de lista del producto, o null si tiene un solo precio. */
export function precioListaDe(p: ConPrecios): number | null {
  const l = num(p.precioLista);
  return l !== null && Number.isFinite(l) && l > 0 ? l : null;
}

/** Precio por unidad de venta que corresponde a la forma de pago. */
export function precioSegunPago(p: ConPrecios, formaPago: string | null | undefined): number {
  const lista = precioListaDe(p);
  return cobraPrecioLista(formaPago) && lista !== null ? lista : Number(p.precioVenta) || 0;
}
