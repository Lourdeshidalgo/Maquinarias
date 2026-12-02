// Estados de una orden de servicio técnico y reglas que comparten la pantalla
// y el servidor. Sin dependencias de servidor.

// Cinco estados. "Entregado" no es un estado: es una marca de la orden terminada (entregadoAt),
// que se pone sola al cobrarla en el Punto de venta o con "Entregar sin cobrar" (garantía).
export const ESTADOS_SERVICIO = [
  { estado: 'PENDIENTE', etiqueta: 'Pendiente', color: '#b45309', fondo: '#fef3c7', ayuda: 'Ingresó el equipo: falta presupuestar o que el cliente responda' },
  { estado: 'ACEPTADO', etiqueta: 'Aceptado', color: '#1d4ed8', fondo: '#dbeafe', ayuda: 'El cliente aceptó: se está reparando (los repuestos se descontaron del stock)' },
  { estado: 'TERMINADO', etiqueta: 'Terminado', color: '#15803d', fondo: '#dcfce7', ayuda: 'Reparación terminada: avisarle al cliente y cobrar al entregar' },
  { estado: 'NO_ACEPTADO', etiqueta: 'No aceptado', color: '#b91c1c', fondo: '#fee2e2', ayuda: 'El cliente no aceptó el presupuesto' },
  { estado: 'CANCELADO', etiqueta: 'Cancelado', color: '#475569', fondo: '#e2e8f0', ayuda: 'Orden cancelada' },
] as const;

export type EstadoServicio = (typeof ESTADOS_SERVICIO)[number]['estado'];

// Estados de antes (10) → los cinco de ahora. La migración los convierte; esto cubre una base
// que se sincronizó sin correrla (prisma db push no ejecuta los UPDATE).
const ANTERIORES: Record<string, EstadoServicio> = {
  RECIBIDO: 'PENDIENTE', COTIZADO: 'PENDIENTE', EN_REPARACION: 'ACEPTADO', EN_ESPERA: 'ACEPTADO',
  LISTO: 'TERMINADO', ENTREGADO: 'TERMINADO', SIN_REPARACION: 'TERMINADO',
};

/** Nombres guardados que corresponden a un estado (el de ahora y los de antes), para filtrar. */
export const nombresDe = (e: EstadoServicio) => [e, ...Object.keys(ANTERIORES).filter((k) => ANTERIORES[k] === e)];

/** Estado de la orden con los nombres de ahora. */
export const estadoActual = (e: string): EstadoServicio => ANTERIORES[e] ?? (e as EstadoServicio);

/** La orden ya se entregó (cobrada en el POS o entregada sin cobrar): no se modifica más. */
export const estaEntregada = (o: { entregadoAt?: Date | string | null; ventaId?: string | null; estado?: string }) =>
  !!o.entregadoAt || !!o.ventaId || o.estado === 'ENTREGADO';

export const infoEstado = (e: string) => ESTADOS_SERVICIO.find((x) => x.estado === estadoActual(e)) ?? ESTADOS_SERVICIO[0];

/** Estados en los que los repuestos tienen que estar descontados del stock. */
export const ESTADOS_CON_STOCK: EstadoServicio[] = ['ACEPTADO', 'TERMINADO'];

/** Estados desde los que se puede cobrar la orden en el POS (si todavía no se entregó). */
export const ESTADOS_COBRABLES: EstadoServicio[] = ['ACEPTADO', 'TERMINADO'];

/** Estados que siguen "en curso" (el equipo puede estar todavía en el taller). */
export const ESTADOS_EN_CURSO: EstadoServicio[] = ['PENDIENTE', 'ACEPTADO', 'TERMINADO'];

/** A qué estados se puede pasar desde cada uno (botones de la orden). */
export const TRANSICIONES: Record<EstadoServicio, EstadoServicio[]> = {
  PENDIENTE: ['ACEPTADO', 'NO_ACEPTADO', 'CANCELADO'],
  ACEPTADO: ['TERMINADO', 'PENDIENTE', 'CANCELADO'],
  TERMINADO: ['ACEPTADO', 'CANCELADO'], // se entrega cobrando en el POS (o "Entregar sin cobrar")
  NO_ACEPTADO: ['PENDIENTE', 'CANCELADO'],
  CANCELADO: ['PENDIENTE'],
};

/** Cómo entró la orden: en el taller o por WhatsApp. */
export const TIPOS_ORDEN = [
  { tipo: 'TALLER', etiqueta: 'Orden de taller' },
  { tipo: 'WHATSAPP', etiqueta: 'WhatsApp' },
] as const;

export const infoTipoOrden = (t: string | null | undefined) => TIPOS_ORDEN.find((x) => x.tipo === t) ?? TIPOS_ORDEN[0];

/** Cómo se atiende la orden (lo eligen al recibir el equipo). */
export const MODALIDADES = [
  { modalidad: 'PRESUPUESTAR', etiqueta: 'A presupuestar', ayuda: 'Se cotiza y se espera que el cliente acepte' },
  { modalidad: 'REPARACION_DIRECTA', etiqueta: 'Reparación directa', ayuda: 'El cliente ya autorizó: se repara sin esperar el presupuesto' },
  { modalidad: 'GARANTIA', etiqueta: 'Garantía', ayuda: 'Sin cargo para el cliente: se puede entregar sin cobrar' },
] as const;

export type Modalidad = (typeof MODALIDADES)[number]['modalidad'];

export const infoModalidad = (m: string | null | undefined) => MODALIDADES.find((x) => x.modalidad === m) ?? MODALIDADES[0];

/** Estados a los que se puede pasar. Una orden ya entregada no cambia de estado. */
export function transicionesDe(estado: string, entregada = false): EstadoServicio[] {
  if (entregada) return [];
  return [...(TRANSICIONES[estadoActual(estado)] ?? [])];
}

/** Accesorios frecuentes para cargar con un clic. */
export const ACCESORIOS_FRECUENTES = ['Espada', 'Cadena', 'Funda / protector', 'Cabezal', 'Tanza', 'Batería', 'Cargador', 'Bolsa recolectora', 'Manual'];

export const FORMAS_PAGO_SENA = ['Efectivo', 'Transferencia', 'Tarjeta'] as const;

export const TIPOS_ITEM = [
  { tipo: 'REPUESTO', etiqueta: 'Repuesto del stock' },
  { tipo: 'MANO_OBRA', etiqueta: 'Mano de obra' },
  { tipo: 'OTRO', etiqueta: 'Otro cargo' },
] as const;

export type ItemServicio = { tipo: string; cantidad: number; precioUnitario: number; ivaPorcentaje?: number };

/** Totales del presupuesto. Los precios ya incluyen IVA (como en el resto del sistema). */
export function totalesServicio(items: ItemServicio[]) {
  let repuestos = 0;
  let manoObra = 0;
  let otros = 0;
  for (const i of items) {
    const sub = (Number(i.cantidad) || 0) * (Number(i.precioUnitario) || 0);
    if (i.tipo === 'REPUESTO') repuestos += sub;
    else if (i.tipo === 'MANO_OBRA') manoObra += sub;
    else otros += sub;
  }
  const r = (x: number) => Math.round(x * 100) / 100;
  return { repuestos: r(repuestos), manoObra: r(manoObra), otros: r(otros), total: r(repuestos + manoObra + otros) };
}
