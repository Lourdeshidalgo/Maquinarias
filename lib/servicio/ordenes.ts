import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { sumarStock } from '@/lib/stock/movimientos';
import { prepararCliente } from '@/lib/clientes/datos';
import { buscarClientes, mismoNombre } from '@/lib/clientes/busqueda';
import { ESTADOS_COBRABLES, ESTADOS_CON_STOCK, FORMAS_PAGO_SENA, TIPOS_ORDEN, MODALIDADES, estaEntregada, estadoActual, infoEstado, totalesServicio, transicionesDe, type EstadoServicio } from '@/lib/servicio/estados';

// Lógica de servidor de las órdenes de servicio técnico. Todo filtra por
// empresaId. Regla central: cotizar no toca el stock; los repuestos se
// descuentan al pasar a ACEPTADO (o a un estado posterior) y vuelven si la
// orden retrocede a cotizada, no se acepta o se cancela.

export class ErrorServicio extends Error {}

type Db = Prisma.TransactionClient;

export type ItemEntrada = {
  tipo: string;
  productoId?: string | null;
  proveedorId?: string | null; // Proveedor elegido para el repuesto (opcional)
  aPedir?: boolean; // Repuesto a pedir al proveedor: se presupuesta pero no descuenta stock
  descripcion?: string;
  cantidad: number | string;
  precioUnitario: number | string;
};

export type DatosOrden = {
  clienteId?: string | null;
  clienteNombre?: string;
  clienteTelefono?: string | null;
  equipoTipo?: string;
  equipoMarca?: string | null;
  equipoModelo?: string | null;
  equipoSerie?: string | null;
  equipoHoras?: string | null;
  fallaReportada?: string;
  diagnostico?: string | null;
  tecnico?: string | null;
  observaciones?: string | null;
  fechaPrometida?: string | null;
  validezDias?: number | string;
  modalidad?: string;
  tipoOrden?: string;
  ordenExterna?: string | null;
  accesorios?: string | null;
  notasInternas?: string | null;
  items?: ItemEntrada[];
};

const CODIGO_PRODUCTO_SERVICIO = 'SERVICIO-TECNICO';
const texto = (v: unknown, max = 500) => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s ? s.slice(0, max) : null;
};

/** Valida y normaliza los ítems del presupuesto (los repuestos se validan contra el catálogo). */
async function normalizarItems(db: Db, empresaId: string, items: ItemEntrada[]) {
  const ids = items.filter((i) => i.tipo === 'REPUESTO' && i.productoId).map((i) => i.productoId as string);
  const productos = ids.length
    ? await db.producto.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, nombre: true, ivaPorcentaje: true, soloCatalogo: true } })
    : [];
  const porId = new Map(productos.map((p) => [p.id, p]));
  const idsProv = items.filter((i) => i.tipo === 'REPUESTO' && i.proveedorId).map((i) => i.proveedorId as string);
  const proveedores = idsProv.length
    ? await db.proveedor.findMany({ where: { empresaId, id: { in: idsProv } }, select: { id: true } })
    : [];
  const provValidos = new Set(proveedores.map((p) => p.id));

  return items.slice(0, 200).map((i, posicion) => {
    const tipo = ['REPUESTO', 'MANO_OBRA', 'OTRO'].includes(i.tipo) ? i.tipo : 'OTRO';
    const cantidad = parseFloat(String(i.cantidad).replace(',', '.'));
    const precio = parseFloat(String(i.precioUnitario).replace(',', '.'));
    if (!Number.isFinite(cantidad) || cantidad <= 0) throw new ErrorServicio('Cada ítem necesita una cantidad mayor a 0.');
    if (!Number.isFinite(precio) || precio < 0) throw new ErrorServicio('Revisá los precios del presupuesto.');
    let productoId: string | null = null;
    let proveedorId: string | null = null;
    let aPedir = false;
    let descripcion = texto(i.descripcion, 250);
    let iva = 21;
    if (tipo === 'REPUESTO') {
      const p = i.productoId ? porId.get(i.productoId) : undefined;
      if (!p) throw new ErrorServicio('Un repuesto del presupuesto no existe en el stock.');
      productoId = p.id;
      // Un proveedor de otra empresa (o borrado) se ignora: el ítem queda sin proveedor.
      proveedorId = i.proveedorId && provValidos.has(i.proveedorId) ? i.proveedorId : null;
      descripcion = descripcion || p.nombre;
      iva = p.ivaPorcentaje.toNumber();
      // Lo que es solo de catálogo no está en el local: siempre se pide al proveedor.
      aPedir = p.soloCatalogo || !!i.aPedir;
    }
    if (!descripcion) throw new ErrorServicio('Cada ítem necesita una descripción.');
    return { tipo, productoId, proveedorId, descripcion, cantidad, precioUnitario: Math.round(precio), ivaPorcentaje: iva, posicion, aPedir };
  });
}

/** Cantidad de cada repuesto que usa la orden (productoId → cantidad). Los "a pedir" no cuentan. */
function consumo(items: { tipo: string; productoId: string | null; aPedir?: boolean; cantidad: { toNumber(): number } | number }[]) {
  const m = new Map<string, number>();
  for (const i of items) {
    if (i.tipo !== 'REPUESTO' || !i.productoId || i.aPedir) continue;
    const q = typeof i.cantidad === 'number' ? i.cantidad : i.cantidad.toNumber();
    m.set(i.productoId, (m.get(i.productoId) ?? 0) + q);
  }
  return m;
}

/**
 * Mueve el stock: positivo descuenta, negativo devuelve. Cada cambio deja su movimiento
 * vinculado a la orden. Devuelve los que quedan en negativo.
 */
async function moverStock(db: Db, empresaId: string, delta: Map<string, number>, origen: { ordenId: string; usuarioId: string | null }) {
  const enNegativo: { nombre: string; stock: number }[] = [];
  for (const [productoId, cantidad] of delta) {
    if (Math.abs(cantidad) < 0.0005) continue;
    const p = await db.producto.findFirst({ where: { id: productoId, empresaId }, select: { nombre: true } });
    if (!p) throw new ErrorServicio('Producto inválido.');
    const stock = await sumarStock(
      db,
      {
        empresaId, productoId, usuarioId: origen.usuarioId, ordenServicioId: origen.ordenId,
        tipo: cantidad > 0 ? 'SERVICIO_DESCUENTO' : 'SERVICIO_DEVOLUCION',
      },
      -cantidad
    );
    if (cantidad > 0 && stock < 0) enNegativo.push({ nombre: p.nombre, stock });
  }
  return enNegativo;
}

async function ordenDeEmpresa(db: Db, empresaId: string, id: string) {
  // Traba la fila hasta que termine la transacción: si en paralelo la cobran o la entregan,
  // este cambio espera y después ve que ya está entregada (no se corrompe lo cobrado).
  await db.$queryRaw`SELECT id FROM "OrdenServicio" WHERE id = ${id} AND "empresaId" = ${empresaId} FOR UPDATE`;
  const orden = await db.ordenServicio.findFirst({ where: { id, empresaId }, include: { items: true } });
  if (!orden) throw new ErrorServicio('Orden no encontrada.');
  return orden;
}

function datosCabecera(d: DatosOrden) {
  const data: Prisma.OrdenServicioUncheckedUpdateInput = {};
  if (d.clienteNombre !== undefined) data.clienteNombre = texto(d.clienteNombre, 150) ?? '';
  if (d.clienteTelefono !== undefined) data.clienteTelefono = texto(d.clienteTelefono, 50);
  if (d.equipoTipo !== undefined) data.equipoTipo = texto(d.equipoTipo, 100) ?? '';
  if (d.equipoMarca !== undefined) data.equipoMarca = texto(d.equipoMarca, 100);
  if (d.equipoModelo !== undefined) data.equipoModelo = texto(d.equipoModelo, 100);
  if (d.equipoSerie !== undefined) data.equipoSerie = texto(d.equipoSerie, 100);
  if (d.equipoHoras !== undefined) data.equipoHoras = texto(d.equipoHoras, 50);
  if (d.fallaReportada !== undefined) data.fallaReportada = texto(d.fallaReportada, 4000) ?? '';
  if (d.diagnostico !== undefined) data.diagnostico = texto(d.diagnostico, 4000);
  if (d.tecnico !== undefined) data.tecnico = texto(d.tecnico, 100);
  if (d.observaciones !== undefined) data.observaciones = texto(d.observaciones, 4000);
  if (d.fechaPrometida !== undefined) data.fechaPrometida = d.fechaPrometida ? new Date(`${d.fechaPrometida}T12:00:00-03:00`) : null;
  if (d.modalidad !== undefined) data.modalidad = MODALIDADES.some((m) => m.modalidad === d.modalidad) ? d.modalidad : 'PRESUPUESTAR';
  if (d.tipoOrden !== undefined) data.tipoOrden = TIPOS_ORDEN.some((t) => t.tipo === d.tipoOrden) ? d.tipoOrden : 'TALLER';
  if (d.ordenExterna !== undefined) data.ordenExterna = texto(d.ordenExterna, 50);
  if (d.accesorios !== undefined) data.accesorios = texto(d.accesorios, 1000);
  if (d.notasInternas !== undefined) data.notasInternas = texto(d.notasInternas, 4000);
  if (d.validezDias !== undefined) data.validezDias = Math.min(365, Math.max(1, parseInt(String(d.validezDias), 10) || 15));
  return data;
}

async function validarCliente(db: Db, empresaId: string, clienteId: string | null | undefined) {
  if (!clienteId) return null;
  const c = await db.cliente.findFirst({ where: { id: clienteId, empresaId }, select: { id: true } });
  if (!c) throw new ErrorServicio('Cliente no encontrado.');
  return c.id;
}

const soloDigitos = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '');

/**
 * Orden nueva sin cliente elegido de la lista: busca uno ya cargado con el mismo nombre, en cualquier orden,
 * (y el mismo teléfono, si se cargó) y si no hay, lo da de alta en Clientes.
 */
async function clienteParaOrdenNueva(empresaId: string, nombre: string, telefono: string | null) {
  const tel = soloDigitos(telefono);
  // Mismo nombre aunque esté escrito en otro orden o sin acentos ("Pérez Juan" = "juan perez")
  const { ids } = await buscarClientes(empresaId, nombre, { skip: 0, take: 50 });
  const mismos = ids.length
    ? (await prisma.cliente.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, razonSocial: true, telefono: true, celular: true } }))
        .filter((c) => mismoNombre(c.razonSocial, nombre))
    : [];
  const igual = mismos.find((c) => !tel || soloDigitos(c.celular) === tel || soloDigitos(c.telefono) === tel)
    ?? (tel ? mismos.find((c) => !c.celular && !c.telefono) : undefined);
  if (igual) return { id: igual.id, nuevo: false };
  const data = await prepararCliente(empresaId, { razonSocial: nombre, celular: telefono, tipoDoc: '99', condicionIva: 'Consumidor Final' });
  try {
    const c = await prisma.cliente.create({ data: { ...data, empresaId, saldoCuentaCorriente: 0 }, select: { id: true } });
    return { id: c.id, nuevo: true };
  } catch (e) {
    // Otro cliente tomó el mismo N° al mismo tiempo: se reintenta una vez con el siguiente.
    if ((e as { code?: string }).code !== 'P2002') throw e;
    const otra = await prepararCliente(empresaId, { razonSocial: nombre, celular: telefono, tipoDoc: '99', condicionIva: 'Consumidor Final' });
    const c = await prisma.cliente.create({ data: { ...otra, empresaId, saldoCuentaCorriente: 0 }, select: { id: true } });
    return { id: c.id, nuevo: true };
  }
}

export async function crearOrden(empresaId: string, usuarioId: string | null, d: DatosOrden) {
  const cabecera = datosCabecera(d);
  if (!cabecera.clienteNombre) throw new ErrorServicio('Indicá el nombre del cliente.');
  if (!cabecera.equipoTipo) throw new ErrorServicio('Indicá qué equipo es (ej: tractor, motosierra).');
  if (!cabecera.fallaReportada) throw new ErrorServicio('Contá la falla que reporta el cliente.');

  // Si no se eligió un cliente de la lista, queda cargado (o vinculado) en Clientes.
  let clienteNuevo = false;
  if (!d.clienteId) {
    const c = await clienteParaOrdenNueva(empresaId, String(cabecera.clienteNombre), (cabecera.clienteTelefono as string | null) ?? null);
    d = { ...d, clienteId: c.id };
    clienteNuevo = c.nuevo;
  }

  for (let intento = 0; intento < 3; intento++) {
    try {
      return await prisma.$transaction(async (tx) => {
        const clienteId = await validarCliente(tx, empresaId, d.clienteId);
        const items = d.items?.length ? await normalizarItems(tx, empresaId, d.items) : [];
        const [ultima, empresa] = await Promise.all([
          tx.ordenServicio.findFirst({ where: { empresaId }, orderBy: { numero: 'desc' }, select: { numero: true } }),
          tx.empresa.findUnique({ where: { id: empresaId }, select: { servicioNumeroDesde: true } }),
        ]);
        // Sigue la numeración del sistema anterior si se configuró un número inicial
        const numero = Math.max((ultima?.numero ?? 0) + 1, empresa?.servicioNumeroDesde ?? 1);
        const orden = await tx.ordenServicio.create({
          data: {
            ...(cabecera as Prisma.OrdenServicioUncheckedCreateInput),
            empresaId,
            numero,
            clienteId,
            estado: 'PENDIENTE',
            items: { create: items },
            eventos: { create: { estadoNuevo: 'PENDIENTE', detalle: 'Ingresó el equipo', usuarioId } },
          },
        });
        return { ...orden, clienteNuevo };
      });
    } catch (e) {
      // Dos órdenes creadas a la vez pueden tomar el mismo número: se reintenta.
      if ((e as { code?: string }).code === 'P2002' && intento < 2) continue;
      throw e;
    }
  }
  throw new ErrorServicio('No se pudo numerar la orden. Probá de nuevo.');
}

export async function actualizarOrden(empresaId: string, id: string, usuarioId: string | null, d: DatosOrden) {
  return prisma.$transaction(async (tx) => {
    const orden = await ordenDeEmpresa(tx, empresaId, id);
    if (estaEntregada(orden)) throw new ErrorServicio('La orden ya fue entregada: no se puede modificar.');

    const data = datosCabecera(d);
    if (d.clienteId !== undefined) data.clienteId = await validarCliente(tx, empresaId, d.clienteId);
    if (data.clienteNombre === '') throw new ErrorServicio('Indicá el nombre del cliente.');
    if (data.equipoTipo === '') throw new ErrorServicio('Indicá qué equipo es.');
    if (data.fallaReportada === '') throw new ErrorServicio('Contá la falla que reporta el cliente.');

    let enNegativo: { nombre: string; stock: number }[] = [];
    if (d.items !== undefined) {
      const nuevos = await normalizarItems(tx, empresaId, d.items);
      // Si los repuestos ya estaban descontados, se descuenta o devuelve solo la diferencia.
      if (orden.stockDescontado) {
        const antes = consumo(orden.items);
        const despues = consumo(nuevos);
        const delta = new Map<string, number>();
        for (const k of new Set([...antes.keys(), ...despues.keys()])) delta.set(k, (despues.get(k) ?? 0) - (antes.get(k) ?? 0));
        enNegativo = await moverStock(tx, empresaId, delta, { ordenId: id, usuarioId });
        if ([...delta.values()].some((v) => Math.abs(v) > 0.0005)) {
          await tx.ordenServicioEvento.create({
            data: { ordenId: id, estadoAnterior: orden.estado, estadoNuevo: orden.estado, detalle: 'Cambiaron los repuestos: se ajustó el stock', usuarioId },
          });
        }
      }
      await tx.ordenServicioItem.deleteMany({ where: { ordenId: id } });
      if (nuevos.length) await tx.ordenServicioItem.createMany({ data: nuevos.map((n) => ({ ...n, ordenId: id })) });
    }
    await tx.ordenServicio.update({ where: { id }, data });
    return { enNegativo };
  });
}

export async function cambiarEstado(empresaId: string, id: string, usuarioId: string | null, nuevo: string, detalle?: string | null) {
  return prisma.$transaction(async (tx) => {
    const orden = await ordenDeEmpresa(tx, empresaId, id);
    const actual = estadoActual(orden.estado);
    const destino = nuevo as EstadoServicio;
    if (estaEntregada(orden)) throw new ErrorServicio('La orden ya fue entregada: no cambia de estado.');
    if (!transicionesDe(actual).includes(destino)) {
      throw new ErrorServicio(`No se puede pasar de "${infoEstado(actual).etiqueta}" a "${infoEstado(destino).etiqueta}".`);
    }

    const necesitaStock = ESTADOS_CON_STOCK.includes(destino);
    const uso = consumo(orden.items);
    let enNegativo: { nombre: string; stock: number }[] = [];
    let notaStock = '';
    if (necesitaStock && !orden.stockDescontado && uso.size) {
      enNegativo = await moverStock(tx, empresaId, uso, { ordenId: id, usuarioId });
      notaStock = 'Se descontaron los repuestos del stock';
    } else if (!necesitaStock && orden.stockDescontado && uso.size) {
      await moverStock(tx, empresaId, new Map([...uso].map(([k, v]) => [k, -v])), { ordenId: id, usuarioId });
      notaStock = 'Los repuestos volvieron al stock';
    }

    // Evita que dos cambios simultáneos pisen el estado
    const r = await tx.ordenServicio.updateMany({
      where: { id, empresaId, estado: orden.estado },
      data: { estado: destino, stockDescontado: necesitaStock ? true : false },
    });
    if (r.count !== 1) throw new ErrorServicio('La orden cambió mientras tanto. Recargá e intentá de nuevo.');

    await tx.ordenServicioEvento.create({
      data: {
        ordenId: id,
        estadoAnterior: actual,
        estadoNuevo: destino,
        detalle: [texto(detalle, 500), notaStock].filter(Boolean).join(' · ') || null,
        usuarioId,
      },
    });
    return { estado: destino, enNegativo, notaStock };
  });
}

/**
 * "Entregar sin cobrar" (garantía, o el equipo vuelve sin arreglo y sin cargo): marca la orden
 * terminada como entregada, sin pasar por el POS. Si hay que cobrar algo, se entrega cobrando.
 */
export async function entregarSinCobrar(empresaId: string, id: string, usuarioId: string | null) {
  return prisma.$transaction(async (tx) => {
    const orden = await ordenDeEmpresa(tx, empresaId, id);
    if (estaEntregada(orden)) throw new ErrorServicio('La orden ya fue entregada.');
    if (estadoActual(orden.estado) !== 'TERMINADO') throw new ErrorServicio('Primero marcá la orden como terminada.');
    if (orden.senaMonto.toNumber() > 0) {
      throw new ErrorServicio('La orden tiene una seña: cobrala en el POS (se descuenta la seña) o anulá la seña antes de entregarla sin cobrar.');
    }
    await tx.ordenServicio.update({ where: { id }, data: { entregadoAt: new Date() } });
    await tx.ordenServicioEvento.create({
      data: { ordenId: id, estadoAnterior: 'TERMINADO', estadoNuevo: 'TERMINADO', detalle: 'Entregada sin cobrar', usuarioId },
    });
  });
}

/** Producto interno (oculto) que se usa para facturar mano de obra y otros cargos en el POS. */
export async function productoServicio(db: Db | typeof prisma, empresaId: string) {
  const existente = await db.producto.findFirst({ where: { empresaId, codigo: CODIGO_PRODUCTO_SERVICIO }, select: { id: true } });
  if (existente) return existente.id;
  const creado = await db.producto.create({
    data: {
      empresaId, codigo: CODIGO_PRODUCTO_SERVICIO, nombre: 'Servicio técnico', categoria: 'Servicio técnico', unidad: 'unidad',
      precioCosto: 0, precioVenta: 0, ivaPorcentaje: 21, stockActual: 0, stockMinimo: 0,
      activo: false, // no aparece en Stock, POS ni costos
    },
    select: { id: true },
  });
  return creado.id;
}

export type LineaCobro = {
  productoId: string;
  nombre: string;
  cantidad: number;
  precioUnitario: number;
  descontarStock: boolean;
};

/** Líneas para cobrar la orden en el POS, con los precios del presupuesto. */
export async function lineasParaCobro(empresaId: string, ordenId: string) {
  const orden = await prisma.ordenServicio.findFirst({ where: { id: ordenId, empresaId }, include: { items: { orderBy: { posicion: 'asc' } } } });
  if (!orden) throw new ErrorServicio('Orden de servicio no encontrada.');
  if (orden.ventaId) throw new ErrorServicio(`La orden N° ${orden.numero} ya fue cobrada.`);
  if (estaEntregada(orden)) throw new ErrorServicio(`La orden N° ${orden.numero} ya fue entregada.`);
  if (!ESTADOS_COBRABLES.includes(estadoActual(orden.estado))) {
    throw new ErrorServicio(`La orden N° ${orden.numero} está "${infoEstado(orden.estado).etiqueta}": solo se cobran órdenes aceptadas.`);
  }
  if (!orden.items.length) throw new ErrorServicio('La orden no tiene ítems para cobrar.');
  const sena = orden.senaMonto.toNumber();
  const total = totalesServicio(orden.items.map((i) => ({ tipo: i.tipo, cantidad: i.cantidad.toNumber(), precioUnitario: i.precioUnitario.toNumber() }))).total;
  if (sena > total + 0.005) {
    throw new ErrorServicio(`La seña ($${sena.toLocaleString('es-AR')}) supera el total de la orden ($${total.toLocaleString('es-AR')}). Revisá el presupuesto o la seña.`);
  }

  const servicioId = orden.items.some((i) => i.tipo !== 'REPUESTO') ? await productoServicio(prisma, empresaId) : null;
  const lineas: LineaCobro[] = orden.items.map((i) => ({
    productoId: i.tipo === 'REPUESTO' && i.productoId ? i.productoId : (servicioId as string),
    nombre: i.descripcion,
    cantidad: i.cantidad.toNumber(),
    precioUnitario: i.precioUnitario.toNumber(),
    // Los repuestos se descontaron al aceptar; la mano de obra no tiene stock.
    descontarStock: i.tipo === 'REPUESTO' && !orden.stockDescontado && !i.aPedir,
  }));
  return { orden, lineas, sena };
}

/** Marca la orden como entregada y cobrada (se llama dentro de la transacción de la venta). */
export async function marcarEntregadaPorVenta(tx: Db, empresaId: string, ordenId: string, ventaId: string, usuarioId: string | null, comprobante: string) {
  const r = await tx.ordenServicio.updateMany({
    where: { id: ordenId, empresaId, ventaId: null, entregadoAt: null },
    // Cobrar es entregar: la orden queda terminada y con la marca de entregada.
    data: { estado: 'TERMINADO', entregadoAt: new Date(), ventaId, stockDescontado: true },
  });
  if (r.count !== 1) throw new ErrorServicio('La orden ya fue entregada.');
  await tx.ordenServicioEvento.create({
    data: { ordenId, estadoNuevo: 'TERMINADO', detalle: `Entregada: cobrada en el POS · ${comprobante}`, usuarioId },
  });
}

function inicioDelDia(fecha = new Date()) {
  const dia = fecha.toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
  return new Date(`${dia}T00:00:00-03:00`);
}

async function diaCerrado(db: Db, empresaId: string, fecha: Date) {
  const z = await db.cierreCaja.findFirst({ where: { empresaId, tipo: 'Z', fecha: inicioDelDia(fecha) }, select: { id: true } });
  return !!z;
}

/**
 * Registra, cambia o anula (monto 0) la seña de una orden. La seña entra a la
 * caja del día (Cierre Z) y al cobrar en el POS se descuenta de lo que paga el
 * cliente. No se puede tocar si el Cierre Z de ese día ya se hizo.
 */
export async function registrarSena(empresaId: string, id: string, usuarioId: string | null, montoCrudo: unknown, formaPagoCruda: unknown) {
  const monto = Math.round(Number(String(montoCrudo ?? '').replace(/\D/g, '')) || 0);
  const formaPago = String(formaPagoCruda || 'Efectivo');
  if (monto > 0 && !(FORMAS_PAGO_SENA as readonly string[]).includes(formaPago)) throw new ErrorServicio('Elegí cómo pagó la seña.');

  return prisma.$transaction(async (tx) => {
    const orden = await ordenDeEmpresa(tx, empresaId, id);
    if (estaEntregada(orden)) throw new ErrorServicio('La orden ya fue entregada: la seña no se puede cambiar.');
    if (['CANCELADO', 'NO_ACEPTADO'].includes(orden.estado) && monto > 0) throw new ErrorServicio('La orden no está activa.');
    const anterior = orden.senaMonto.toNumber();
    if (anterior === monto && (monto === 0 || orden.senaFormaPago === formaPago)) return { senaMonto: monto };
    if (anterior > 0 && orden.senaFecha && (await diaCerrado(tx, empresaId, orden.senaFecha))) {
      throw new ErrorServicio('La seña ya entró en un Cierre Z: no se puede cambiar. Si la devolvés, cargala como egreso.');
    }
    if (monto > 0 && (await diaCerrado(tx, empresaId, new Date()))) {
      throw new ErrorServicio('El Cierre Z de hoy ya se hizo: no se pueden registrar más cobros en esta jornada.');
    }
    await tx.ordenServicio.update({
      where: { id },
      data: monto > 0
        ? { senaMonto: monto, senaFormaPago: formaPago, senaFecha: new Date() }
        : { senaMonto: 0, senaFormaPago: null, senaFecha: null },
    });
    const pesos = (n: number) => `$${n.toLocaleString('es-AR')}`;
    await tx.ordenServicioEvento.create({
      data: {
        ordenId: id, estadoAnterior: orden.estado, estadoNuevo: orden.estado, usuarioId,
        detalle: monto > 0
          ? `${anterior > 0 ? 'Seña modificada' : 'Seña recibida'}: ${pesos(monto)} (${formaPago})`
          : `Seña anulada (era ${pesos(anterior)})`,
      },
    });
    return { senaMonto: monto };
  });
}
