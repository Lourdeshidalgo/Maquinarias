// Historial del cliente: lo que compró (y cómo pagó) y sus órdenes de servicio técnico, del más
// nuevo al más viejo. Sirve para la garantía: "¿cuándo lo compró?". Sin base de datos, para probarlo.

export type EntradaHistorial =
  | {
      tipo: 'compra' | 'devolucion';
      id: string;
      fecha: string;
      comprobante: string;
      formaPago: string;
      total: number;
      items: { nombre: string; cantidad: number; precioUnitario?: number; subtotal?: number }[];
      ordenServicio: { id: string; numero: number } | null; // compra con la que se cobró una orden
    }
  | {
      tipo: 'pago'; // pago a cuenta corriente (entrega de dinero, sin comprobante de venta)
      id: string;
      fecha: string;
      concepto: string;
      total: number;
      saldo: number; // saldo de la cuenta después del pago
      items: { nombre: string; cantidad: number }[];
    }
  | {
      tipo: 'servicio';
      id: string;
      fecha: string;
      numero: number;
      equipo: string;
      estado: string;
      entregada: boolean;
      total: number;
      items: { nombre: string; cantidad: number }[]; // repuestos y mano de obra de la orden
    };

/** Junta compras y órdenes en una sola lista, del más nuevo al más viejo. */
export function armarHistorial(entradas: EntradaHistorial[]): EntradaHistorial[] {
  return [...entradas].sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
}

/** Texto de la entrada para buscar en ella (producto, comprobante, forma de pago, equipo…). */
export function textoEntrada(e: EntradaHistorial): string {
  const items = e.items.map((i) => i.nombre).join(' ');
  if (e.tipo === 'pago') return `pago cuenta corriente ${e.concepto}`;
  return e.tipo === 'servicio'
    ? `servicio tecnico orden ${e.numero} ${e.equipo} ${items}`
    : `${e.tipo === 'devolucion' ? 'devolucion' : 'compra'} ${e.comprobante} ${e.formaPago} ${items}${e.ordenServicio ? ` servicio tecnico orden ${e.ordenServicio.numero}` : ''}`;
}

/** "hoy", "ayer", "hace 5 días", "hace 3 meses", "hace 1 año y 2 meses". */
export function haceCuanto(fecha: Date | string, hoy: Date = new Date()): string {
  const d = new Date(fecha);
  const dias = Math.floor((Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()) - Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) / 86_400_000);
  if (dias <= 0) return 'hoy';
  if (dias === 1) return 'ayer';
  if (dias < 31) return `hace ${dias} días`;
  let meses = (hoy.getFullYear() - d.getFullYear()) * 12 + (hoy.getMonth() - d.getMonth());
  if (hoy.getDate() < d.getDate()) meses--;
  meses = Math.max(1, meses);
  if (meses < 12) return `hace ${meses} ${meses === 1 ? 'mes' : 'meses'}`;
  const anios = Math.floor(meses / 12);
  const resto = meses % 12;
  return `hace ${anios} ${anios === 1 ? 'año' : 'años'}${resto ? ` y ${resto} ${resto === 1 ? 'mes' : 'meses'}` : ''}`;
}
