// Historial de ventas por renglón: qué se vendió, a quién, cuándo, cómo pagó y si fue por servicio
// técnico. Para buscar "bujia" y ver todas las veces que se vendió (garantía). Sin base de datos, para probarlo.

export type Movimiento = {
  id: string;
  origen: 'venta' | 'devolucion' | 'servicio'; // servicio = orden entregada sin cobrar (garantía / sin cargo)
  fecha: string;
  cliente: { id: string; nombre: string } | null;
  producto: string;
  codigo: string | null;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
  comprobante: string | null;
  ventaId: string | null;
  formaPago: string;
  ordenServicio: { id: string; numero: number } | null;
};

export const FORMA_SIN_CARGO = 'Sin cargo';

/** Saca acentos y pasa a minúsculas: "Bujía" → "bujia". Igual que hace la base al buscar. */
export const sinAcentos = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Cada letra que puede venir con o sin acento (en mayúscula y minúscula).
const VARIANTES: Record<string, string> = {
  a: 'aáàâAÁÀÂ', e: 'eéèêEÉÈÊ', i: 'iíìîIÍÌÎ', o: 'oóòôOÓÒÔ', u: 'uúùûüUÚÙÛÜ', n: 'nñNÑ',
};

/**
 * Patrones (expresión regular, sin distinguir mayúsculas) para cada palabra: "bujia" → "bujía" y "Bujía"
 * también coinciden. Usa alternativas en vez de translate() para que ande igual en cualquier
 * codificación de la base. Todas las palabras tienen que aparecer.
 */
export function patronesBusqueda(q: string): string[] {
  return sinAcentos(q)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6)
    .map((p) =>
      [...p.slice(0, 40)]
        .map((c) => (VARIANTES[c] ? `(${[...VARIANTES[c]].join('|')})` : c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
        .join(''),
    );
}

/** ¿El texto tiene todas las palabras? (para filtrar en pantalla, sin acentos). */
export function coincide(texto: string, q: string): boolean {
  const t = sinAcentos(texto);
  return sinAcentos(q).split(/\s+/).filter(Boolean).every((p) => t.includes(p));
}

/** Fecha "AAAA-MM-DD" del filtro → límite del día en Argentina (UTC−3). */
export function limiteDia(fecha: string | null, fin: boolean): Date | null {
  if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return null;
  return new Date(`${fecha}T${fin ? '23:59:59.999' : '00:00:00.000'}-03:00`);
}
