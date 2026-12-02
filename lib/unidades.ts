// Unidades de venta de un producto. Cada producto elige la suya.
// kg y g se venden por peso (el precio es por kg y la cantidad se carga en gramos);
// las demás se venden por cantidad (litro y metro aceptan decimales, ej. 1,5).

export const UNIDADES_VENTA = [
  { valor: 'unidad', etiqueta: 'Unidad', opcion: 'Por unidad' },
  { valor: 'kg', etiqueta: 'Kilogramo', opcion: 'Por kilogramo (kg)' },
  { valor: 'g', etiqueta: 'Gramo', opcion: 'Por gramo (g, precio por kg)' },
  { valor: 'paquete', etiqueta: 'Paquete', opcion: 'Paquete' },
  { valor: 'caja', etiqueta: 'Caja', opcion: 'Caja' },
  { valor: 'pack', etiqueta: 'Pack', opcion: 'Pack' },
  { valor: 'bolsa', etiqueta: 'Bolsa', opcion: 'Bolsa' },
  { valor: 'docena', etiqueta: 'Docena', opcion: 'Docena' },
  { valor: 'par', etiqueta: 'Par', opcion: 'Par' },
  { valor: 'litro', etiqueta: 'Litro', opcion: 'Litro (l)' },
  { valor: 'metro', etiqueta: 'Metro', opcion: 'Metro (m)' },
] as const;

/** "Unidad", "Paquete", "Kilogramo"… (si es una unidad que no está en la lista, tal cual). */
export const etiquetaUnidad = (u: string | null | undefined) => UNIDADES_VENTA.find((x) => x.valor === u)?.etiqueta ?? (u || 'Unidad');

/** ¿Se vende por peso? (precio por kg, cantidad en gramos) */
export const esPorPeso = (u: string | null | undefined) => u === 'kg' || u === 'g';

/** Unidad válida para guardar: una de la lista, o "unidad". */
export const unidadValida = (u: unknown): string =>
  typeof u === 'string' && UNIDADES_VENTA.some((x) => x.valor === u) ? u : 'unidad';
