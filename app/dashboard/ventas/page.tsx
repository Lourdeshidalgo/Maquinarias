'use client';

import { useState, useEffect, useRef } from 'react';
import { ShoppingCart, Search, Trash2, CheckCircle2, AlertOctagon, ScanBarcode, Volume2, VolumeX, Info } from 'lucide-react';
import { playBeepSuccess, playBeepError } from '@/lib/sound';
import { formatMoney, todayArgentina } from '@/lib/format';
import SelectorClientePOS, { type ClientePOS } from '@/components/ventas/SelectorClientePOS';
import ElegirOrdenCobro from '@/components/ventas/ElegirOrdenCobro';
import { requiereIdentificacion, mensajeIdentificacion } from '@/lib/identificacion';
import { useConfirm } from '@/components/ConfirmDialog';
import { anteriorConStock } from '@/lib/stock/variantes';
import { ESTADOS_COBRABLES, estadoActual } from '@/lib/servicio/estados';
import { cobraPrecioLista, precioListaDe, precioSegunPago } from '@/lib/precios';
import { etiquetaUnidad } from '@/lib/unidades';

// Formas de pago del POS, en botones grandes (un toque).
const FORMAS_PAGO_POS = [
  { valor: 'Efectivo', etiqueta: 'Efectivo', icono: '💵' },
  { valor: 'Tarjeta', etiqueta: 'Tarjeta', icono: '💳' },
  { valor: 'Transferencia', etiqueta: 'Transferencia', icono: '📱' },
  { valor: 'Cuenta Corriente', etiqueta: 'Cuenta corriente', icono: '⚖️' },
];

// Producto del buscador del POS (/api/tenant/pos/productos). Los Decimal llegan como texto.
type ProductoPOS = {
  id: string; codigo: string; nombre: string; categoria: string; unidad: string;
  precioVenta: string; precioLista?: string | null; ivaPorcentaje: string; stockActual: string; talles?: string[]; imagenUrl?: string | null;
  costoActualizadoAt?: string; createdAt?: string; soloCatalogo?: boolean; codigoFabricante?: string | null; ubicacion?: string | null;
  codigos?: { id: string; codigo: string }[];
  // Módulo de maquinaria: rojo y variantes
  grupoId?: string | null; varianteTipo?: string | null; rojo?: boolean; tipo?: string; venderPrimero?: boolean;
};
type FilaPOS =
  | { tipo: 'producto'; producto: ProductoPOS }
  | { tipo: 'grupo'; grupo: { id: string; nombre: string }; rojo: boolean; variantes: ProductoPOS[] };
type Variantes = Record<string, ProductoPOS[]>;

export default function PosPage() {
  // Productos ya vistos (resultados de búsqueda y escaneos), para el carrito y los avisos.
  // La búsqueda es en el servidor: con las listas de muchos proveedores son miles de productos.
  const [productos, setProductos] = useState<any[]>([]);
  const [productosCargadosAt, setProductosCargadosAt] = useState(0); // para calcular la antigüedad del costo sin Date.now() en el render
  const [search, setSearch] = useState('');
  const [filas, setFilas] = useState<FilaPOS[]>([]); // renglones de la búsqueda: producto suelto o repuesto con variantes
  const [paginaBusqueda, setPaginaBusqueda] = useState({ page: 1, totalPages: 1 });
  const [buscando, setBuscando] = useState(false);
  // Módulo "Maquinaria y repuestos": se ven también los productos en rojo y las variantes juntas
  const [conModulo, setConModulo] = useState(false);
  const [esDueno, setEsDueno] = useState(false);
  const [eleccionEscaner, setEleccionEscaner] = useState<{ codigo: string; opciones: ProductoPOS[]; variantes: Variantes } | null>(null);
  const { confirm, confirmNode } = useConfirm();
  
  // POS Cart State
  const [cart, setCart] = useState<any[]>([]);
  // Producto esperando que se elija el talle antes de entrar al carrito
  const [pendingTalleProduct, setPendingTalleProduct] = useState<any>(null);
  // Cliente de la venta. Se busca en el servidor (puede haber miles); por defecto, Consumidor Final.
  const [clienteSel, setClienteSel] = useState<ClientePOS | null>(null);
  const [clienteGenerico, setClienteGenerico] = useState<ClientePOS | null>(null);
  const selectedClienteId = clienteSel?.id ?? '';
  // Cobro de una orden de servicio técnico (/dashboard/ventas?orden=ID): el carrito
  // muestra la orden y no se edita; el servidor cobra las líneas de la orden.
  const [ordenCobro, setOrdenCobro] = useState<{ id: string; numero: number; sena: number; senaFormaPago: string | null } | null>(null);
  const ordenClienteRef = useRef<ClientePOS | null>(null);
  const [formaPago, setFormaPago] = useState('Efectivo');
  const [verOpciones, setVerOpciones] = useState(false); // comprobante, descuento al total, neto e IVA
  const [descuentoTicketTipo, setDescuentoTicketTipo] = useState<'NINGUNO' | 'PORCENTAJE' | 'MONTO'>('NINGUNO');
  const [descuentoTicketValor, setDescuentoTicketValor] = useState('');
  const [tipoComprobanteSeleccionado, setTipoComprobanteSeleccionado] = useState('auto');
  const [facturacionTipoDoc, setFacturacionTipoDoc] = useState('CUIT');
  const [facturacionNroDoc, setFacturacionNroDoc] = useState('');
  const [facturacionRazonSocial, setFacturacionRazonSocial] = useState('');
  const [facturacionCondicionIva, setFacturacionCondicionIva] = useState('Responsable Inscripto');
  const [facturacionDireccion, setFacturacionDireccion] = useState('');
  const [facturacionEmail, setFacturacionEmail] = useState('');
  
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  
  // Dialog / Result states
  const [successResult, setSuccessResult] = useState<any>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [cajaCerrada, setCajaCerrada] = useState<{ cerrado: boolean; cerradoAt?: string | null }>({ cerrado: false });

  // Barcode scanner states
  const scannerRef = useRef<HTMLInputElement>(null);
  const scanBufferRef = useRef('');
  const scanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [scanError, setScanError] = useState('');
  const [scannerEnabled, setScannerEnabled] = useState(true);
  const [scanFeedback, setScanFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // In-screen toast notifications (replaces blocking alert() dialogs)
  const [toast, setToast] = useState<{ type: 'error' | 'info'; msg: string } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (msg: string, type: 'error' | 'info' = 'error') => {
    setToast({ type, msg });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  };

  // Guarda los productos vistos (los nuevos pisan a los viejos: stock y precio al día).
  const recordarProductos = (lista: ProductoPOS[]) => {
    if (!lista.length) return;
    setProductos((prev) => {
      const m = new Map(prev.map((p) => [p.id, p]));
      for (const p of lista) m.set(p.id, p);
      return [...m.values()];
    });
    setProductosCargadosAt(Date.now());
  };
  const productosDeFilas = (fs: FilaPOS[]) => fs.flatMap((f) => (f.tipo === 'grupo' ? f.variantes : [f.producto]));

  /** Busca en el servidor (página 1 reemplaza los resultados; las siguientes se agregan). */
  const buscarProductos = async (texto: string, page = 1) => {
    setBuscando(true);
    try {
      const params = new URLSearchParams({ page: String(page) });
      if (texto.trim()) params.set('search', texto.trim());
      const r = await fetch(`/api/tenant/pos/productos?${params}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'No se pudo buscar.');
      const nuevas: FilaPOS[] = Array.isArray(d.filas) ? d.filas : [];
      setFilas((prev) => (page === 1 ? nuevas : [...prev, ...nuevas]));
      setPaginaBusqueda({ page: d.page || page, totalPages: d.totalPages || 1 });
      setConModulo(!!d.conModulo);
      recordarProductos(productosDeFilas(nuevas));
    } catch (err) {
      console.error('Búsqueda del POS:', err);
    } finally {
      setBuscando(false);
    }
  };

  const loadData = async () => {
    try {
      const [, cliRes, cierreRes] = await Promise.all([
        buscarProductos(search, 1),
        fetch('/api/tenant/clientes?generico=1'),
        fetch(`/api/tenant/cierre-z?fecha=${todayArgentina()}`),
      ]);

      const cliData = await cliRes.json();
      const cierreData = await cierreRes.json().catch(() => null);

      if (cierreRes.ok && cierreData) {
        setCajaCerrada({ cerrado: !!cierreData.cerrado, cerradoAt: cierreData.cerradoAt });
        if (cierreData.cerrado) {
          setCart([]);
        }
      }
      
      // Por defecto, "Consumidor Final Genérico"
      const generico: ClientePOS | null = cliRes.ok && cliData?.id ? cliData : null;
      setClienteGenerico(generico);
      if (ordenClienteRef.current) {
        setClienteSel(ordenClienteRef.current); // cliente de la orden de servicio que se está cobrando
      } else {
        setClienteSel(generico);
      }
    } catch (err) {
      console.error('Failed to load POS data:', err);
    } finally {
      setLoading(false);
    }
  };

  // Efectivo: el precio de venta de siempre. Otra forma de pago: el de lista, si el producto lo tiene.
  const getEffectiveUnitPrice = (product: any, fp: string = formaPago) => {
    const price = precioSegunPago(product, fp);
    return product.unidad === 'g' ? price / 1000 : price;
  };

  const getPriceLabel = (product: any) => {
    const price = parseFloat(product.precioVenta).toLocaleString('es-AR');
    const lista = precioListaDe(product);
    const lineaLista = lista !== null ? ` · lista $${lista.toLocaleString('es-AR')}` : '';
    if (product.unidad === 'g') return `$${price} / kg${lineaLista}`;
    if (product.unidad === 'kg') return `$${price} / kg${lineaLista}`;
    return `$${price} / ${etiquetaUnidad(product.unidad).toLowerCase()}${lineaLista}`;
  };

  // Al cambiar la forma de pago, el carrito pasa al precio de efectivo o al de lista.
  const cambiarFormaPago = (fp: string) => {
    setFormaPago(fp);
    setCart((c) => c.map((item) => {
      if (!item.precios) return item; // líneas de una orden de servicio: precio del presupuesto
      const ref = precioSegunPago(item.precios, fp);
      const unit = item.unidad === 'g' ? ref / 1000 : ref;
      return { ...item, precioUnitario: unit, precioReferencia: ref, subtotal: item.cantidad * unit };
    }));
  };
  const hayPrecioLista = cart.some((i) => i.precios && precioListaDe(i.precios) !== null);

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Búsqueda en el servidor mientras se escribe (la primera carga la hace loadData)
  const primeraBusqueda = useRef(true);
  useEffect(() => {
    if (primeraBusqueda.current) {
      primeraBusqueda.current = false;
      return;
    }
    const t = setTimeout(() => buscarProductos(search, 1), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);


  // Cargar una orden de servicio técnico en el carrito para cobrarla (desde la orden con
  // ?orden=ID o con el botón "Cobrar servicio técnico" del carrito).
  const cargarOrdenParaCobrar = async (ordenId: string) => {
      try {
        const r = await fetch(`/api/tenant/servicio/ordenes/${ordenId}`);
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'No se encontró la orden.');
        const o = d.orden;
        if (o.venta) throw new Error(`La orden N° ${o.numero} ya fue cobrada.`);
        if (!(ESTADOS_COBRABLES as string[]).includes(estadoActual(o.estado))) throw new Error(`La orden N° ${o.numero} todavía no fue aceptada por el cliente.`);
        setCart(o.items.map((i: { id: string; productoId: string | null; descripcion: string; cantidad: number; precioUnitario: number; ivaPorcentaje: number }) => ({
          productoId: `orden-${i.id}`, // ítem de la orden: no se edita ni se mezcla con lo que se agregue aparte
          nombre: i.descripcion,
          unidad: 'unidad',
          talle: null,
          precioUnitario: i.precioUnitario,
          precioReferencia: i.precioUnitario,
          ivaPorcentaje: i.ivaPorcentaje,
          cantidad: i.cantidad,
          subtotal: i.cantidad * i.precioUnitario,
        })));
        setOrdenCobro({ id: o.id, numero: o.numero, sena: Number(o.senaMonto) || 0, senaFormaPago: o.senaFormaPago ?? null });
        if (o.cliente) {
          ordenClienteRef.current = o.cliente;
          setClienteSel(o.cliente);
        }
        window.history.replaceState(null, '', `/dashboard/ventas?orden=${o.id}`);
      } catch (e) {
        setErrorMessage((e as Error).message);
      }
  };

  // ?orden=ID (solo con el módulo "Maquinaria y repuestos"; sin él se ignora el parámetro).
  useEffect(() => {
    const ordenId = new URLSearchParams(window.location.search).get('orden');
    if (!ordenId) return;
    (async () => {
      const sesion = await fetch('/api/auth/session').then((r) => r.json()).catch(() => null);
      if (!sesion?.user?.empresa?.moduloMaquinaria) {
        window.history.replaceState(null, '', '/dashboard/ventas');
        return;
      }
      await cargarOrdenParaCobrar(ordenId);
    })();
  }, []);

  // "Cobrar servicio técnico": elegir la orden; si el carrito tenía otra cosa, se pregunta antes.
  const [eligiendoOrden, setEligiendoOrden] = useState(false);
  const elegirOrden = async (id: string) => {
    setEligiendoOrden(false);
    if (cart.length && !ordenCobro) {
      const ok = await confirm({ title: 'Cobrar la orden', message: 'El carrito tiene productos: se reemplazan por los de la orden de servicio.', confirmText: 'Reemplazar' });
      if (!ok) return;
    }
    await cargarOrdenParaCobrar(id);
  };

  const cancelarCobroOrden = () => {
    setOrdenCobro(null);
    ordenClienteRef.current = null;
    setClienteSel(clienteGenerico);
    setCart([]);
    window.history.replaceState(null, '', '/dashboard/ventas');
  };

  // Mientras se cobra una orden, sus ítems (y el cliente) no se editan: vienen de la orden.
  // Sí se pueden agregar otros productos (un repuesto más, un aceite…) a la misma venta.
  const esDeOrden = (productoId: string) => String(productoId).startsWith('orden-');
  const carritoBloqueadoPorOrden = (productoId?: string) => {
    if (!ordenCobro) return false;
    if (productoId !== undefined && !esDeOrden(productoId)) return false;
    showToast(productoId
      ? `Ese ítem viene de la orden N° ${ordenCobro.numero}: para cambiarlo, editá la orden. Podés agregar otros productos.`
      : `Estás cobrando la orden N° ${ordenCobro.numero}: el cliente es el de la orden.`);
    return true;
  };

  // Monto desde el que ARCA exige identificar al comprador (Configuración AFIP).
  const [umbralIdentificacion, setUmbralIdentificacion] = useState(0);
  // Módulo de costos: días desde los que un costo se considera desactualizado (null = módulo apagado)
  const [umbralCostoRojo, setUmbralCostoRojo] = useState<number | null>(null);
  useEffect(() => {
    fetch('/api/auth/session')
      .then((r) => r.json())
      .then((d) => {
        setUmbralIdentificacion(Number(d?.user?.empresa?.configAfip?.montoIdentificacion) || 0);
        setEsDueno(d?.user?.rol === 'OWNER');
        const rojo = d?.user?.empresa?.costos?.umbralRojo;
        setUmbralCostoRojo(typeof rojo === 'number' ? rojo : null);
      })
      .catch(() => setUmbralIdentificacion(0));
  }, []);

  // Aviso discreto (no bloquea la venta) si el costo del producto está en rojo.
  const diasCostoDesactualizado = (productoId: string): number | null => {
    if (umbralCostoRojo === null) return null;
    const fecha = productos.find((p) => p.id === productoId)?.costoActualizadoAt;
    if (!fecha) return null;
    const dias = Math.floor((productosCargadosAt - new Date(fecha).getTime()) / 86_400_000);
    return dias > umbralCostoRojo ? dias : null;
  };

  const requiereDatosFiscales = ['Factura A', 'Factura B', 'Factura C'].includes(tipoComprobanteSeleccionado);
  // Comprobante con datos fiscales a cargar: "Más opciones" queda abierto para verlos.
  const opcionesAbiertas = verOpciones || requiereDatosFiscales;

  useEffect(() => {
    if (tipoComprobanteSeleccionado === 'Factura A') {
      setFacturacionTipoDoc('CUIT');
      setFacturacionCondicionIva('Responsable Inscripto');
    } else if (tipoComprobanteSeleccionado === 'Factura B') {
      setFacturacionCondicionIva('Consumidor Final');
    } else if (tipoComprobanteSeleccionado === 'Factura C') {
      setFacturacionCondicionIva('Monotributista');
    }
  }, [tipoComprobanteSeleccionado]);

  /**
   * Módulo de maquinaria: lo que el sistema dice que no hay solo lo puede agregar el dueño,
   * confirmando (al cobrar se corrige el stock y queda en los movimientos). true = se puede seguir.
   */
  const permitirSinStock = async (product: ProductoPOS, disponible: number) => {
    if (!conModulo || !esDueno) {
      showToast(`Stock insuficiente. Disponible: ${disponible} ${product.unidad}`);
      return false;
    }
    return confirm({
      title: 'Sin stock en el sistema',
      message: `El sistema dice que no hay stock de «${product.nombre}» (disponible: ${disponible}). ¿Venderlo igual? Al cobrar se corrige el stock y queda registrado en los movimientos.`,
      confirmText: 'Vender igual',
    });
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- también recibe el producto pendiente de talle (sin tipar)
  const addToCart = async (product: any, talle?: string | null, extra: { variantes?: ProductoPOS[] } = {}) => {
    if (cajaCerrada.cerrado) {
      showToast('La caja de hoy ya tiene Cierre Z emitido. No se pueden registrar más ventas en esta jornada.');
      return;
    }
    // Lo que es solo de catálogo no se vende (ni forzado): primero hay que pasarlo a Stock.
    if (product.soloCatalogo) {
      showToast(`«${product.nombre}» está solo en la lista del proveedor: pasalo a Stock para venderlo.`);
      return;
    }

    // Si el producto tiene talles y todavía no se eligió uno, pedirlo primero.
    if (!talle && Array.isArray(product.talles) && product.talles.length > 0) {
      setPendingTalleProduct(product);
      return;
    }

    const talleFinal = talle || null;
    const existing = cart.find((item) => item.productoId === product.id && (item.talle || null) === talleFinal);
    const availableStock = parseFloat(product.stockActual);

    // Variantes: aviso (no bloquea) si hay otra que está desde antes con stock: esa se vende primero.
    if (!existing && product.grupoId && extra.variantes?.length) {
      const anterior = anteriorConStock(extra.variantes, product.id);
      if (anterior) showToast(`Vender primero: ${anterior.nombre} (${anterior.codigo}), que está desde antes y tiene stock.`, 'info');
    }

    if (existing) {
      const nextQty = existing.cantidad + (product.unidad === 'g' ? 100 : product.unidad === 'kg' ? 0.1 : 1);
      if (nextQty > availableStock && !existing.forzado) {
        if (!(await permitirSinStock(product, availableStock))) return;
        setCart((c) => c.map((item) => (item === existing ? { ...item, forzado: true } : item)));
      }
      setCart((c) =>
        c.map((item) =>
          item.productoId === product.id && (item.talle || null) === talleFinal
            ? { ...item, cantidad: nextQty, subtotal: nextQty * item.precioUnitario }
            : item
        )
      );
    } else {
      const initialQty = product.unidad === 'g' ? 100 : product.unidad === 'kg' ? 0.1 : 1;
      let forzado = false;
      if (initialQty > availableStock) {
        if (!(await permitirSinStock(product, availableStock))) return;
        forzado = true;
      }
      setCart((c) => [
        ...c,
        {
          forzado, // el dueño confirmó venderlo sin stock en el sistema
          productoId: product.id,
          nombre: product.nombre,
          unidad: product.unidad,
          talle: talleFinal,
          precioUnitario: getEffectiveUnitPrice(product),
          precioReferencia: precioSegunPago(product, formaPago),
          precios: { precioVenta: product.precioVenta, precioLista: product.precioLista ?? null },
          ivaPorcentaje: parseFloat(product.ivaPorcentaje),
          cantidad: initialQty,
          subtotal: initialQty * getEffectiveUnitPrice(product),
        },
      ]);
    }
  };

  // ?agregar=ID: "Agregar a la venta" desde el despiece
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('agregar');
    if (!id) return;
    (async () => {
      const r = await fetch(`/api/tenant/pos/productos?id=${encodeURIComponent(id)}`);
      const d = await r.json().catch(() => null);
      const p: ProductoPOS | undefined = d?.coincidencias?.[0];
      window.history.replaceState(null, '', '/dashboard/ventas');
      if (!p) return;
      recordarProductos([p]);
      await addToCart(p, null, { variantes: p.grupoId ? d.variantes?.[p.grupoId] : undefined });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Permite cambiar el talle de un ítem ya cargado en el carrito.
  const updateCartTalle = (productoId: string, talleActual: string | null, nuevoTalle: string) => {
    if (carritoBloqueadoPorOrden(productoId)) return;
    setCart(
      cart.map((item) =>
        item.productoId === productoId && (item.talle || null) === talleActual
          ? { ...item, talle: nuevoTalle }
          : item
      )
    );
  };

  const removeFromCart = (productoId: string, talleActual?: string | null) => {
    if (carritoBloqueadoPorOrden(productoId)) return;
    setCart(cart.filter((item) => !(item.productoId === productoId && (item.talle || null) === (talleActual || null))));
  };

  /** Escáner: consulta exacta en el servidor por código principal o alternativo. */
  const buscarPorCodigo = async (code: string) => {
    const r = await fetch(`/api/tenant/pos/productos?codigo=${encodeURIComponent(code.trim())}`);
    const d = await r.json().catch(() => null);
    if (!r.ok || !d) return { coincidencias: [] as ProductoPOS[], variantes: {} as Variantes };
    recordarProductos(d.coincidencias || []);
    return { coincidencias: (d.coincidencias || []) as ProductoPOS[], variantes: (d.variantes || {}) as Variantes };
  };

  const flashFeedback = (ok: boolean, msg: string) => {
    setScanFeedback({ ok, msg });
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => setScanFeedback(null), 2800);
  };

  const addScannedProduct = async (code: string) => {
    if (cajaCerrada.cerrado) {
      setScanError('La caja de hoy ya tiene Cierre Z emitido.');
      playBeepError();
      return;
    }

    setScanError('');

    const { coincidencias, variantes } = await buscarPorCodigo(code);
    if (coincidencias.length === 0) {
      setScanError(`Producto no encontrado con código "${code}".`);
      playBeepError();
      flashFeedback(false, `Código "${code}" no encontrado`);
      return;
    }
    // Varias coincidencias (por ejemplo, variantes con el mismo código alternativo): se elige, nunca al azar.
    if (coincidencias.length > 1) {
      playBeepSuccess();
      setEleccionEscaner({ codigo: code, opciones: coincidencias, variantes });
      return;
    }

    const product = coincidencias[0];
    await addToCart(product, null, { variantes: product.grupoId ? variantes[product.grupoId] : undefined });
    playBeepSuccess();
    flashFeedback(true, `Agregado: ${product.nombre}`);
  };

  // Global HID-scanner listener: scanner types code very fast then presses Enter
  useEffect(() => {
    if (!scannerEnabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const tagName = target?.tagName;
      const inField =
        tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT' || target?.isContentEditable;

      // If user is typing in the barcode box, let it submit on Enter only
      if (target === scannerRef.current) return;

      // Scanner buffer: capture non-modifier printable keys even when no input focused
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        scanBufferRef.current += e.key;
        if (scanTimerRef.current) clearTimeout(scanTimerRef.current);
        scanTimerRef.current = setTimeout(() => {
          scanBufferRef.current = '';
        }, 80);
        return;
      }

      // Enter completes the scanned code
      if (e.key === 'Enter' && scanBufferRef.current.length >= 4) {
        e.preventDefault();
        const code = scanBufferRef.current;
        scanBufferRef.current = '';
        if (inField) return;
        addScannedProduct(code);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scannerEnabled, productos, cart]);

  const updateCartQty = (productoId: string, talleActual: string | null, value: string) => {
    if (carritoBloqueadoPorOrden(productoId)) return;
    const item = cart.find((i) => i.productoId === productoId && (i.talle || null) === talleActual);
    const originalProd = productos.find((p) => p.id === productoId);
    const enteredQty = parseFloat(value);
    const qty = item?.unidad === 'kg' ? enteredQty / 1000 : enteredQty;
    if (isNaN(qty) || qty <= 0) return;

    if (item && originalProd) {
      if (qty > parseFloat(originalProd.stockActual) && !item.forzado) {
        showToast(`Stock insuficiente. Disponible: ${parseFloat(originalProd.stockActual)} ${originalProd.unidad}`);
        return;
      }

      setCart(
        cart.map((i) =>
          i.productoId === productoId && (i.talle || null) === talleActual
            ? { ...i, cantidad: qty, subtotal: qty * i.precioUnitario }
            : i
        )
      );
    }
  };

  const updateCartDescuento = (productoId: string, talleActual: string | null, value: string) => {
    if (carritoBloqueadoPorOrden(productoId)) return;
    let pct = parseFloat(value);
    if (isNaN(pct)) pct = 0;
    pct = Math.min(100, Math.max(0, pct));

    setCart(
      cart.map((i) =>
        i.productoId === productoId && (i.talle || null) === talleActual
          ? { ...i, descuentoPorcentaje: pct }
          : i
      )
    );
  };

  // Calculators
  const calculateCartTotals = () => {
    let total = 0;
    let net21 = 0;
    let iva21 = 0;
    let net105 = 0;
    let iva105 = 0;
    let exento = 0;

    cart.forEach((item) => {
      const itemNeto = item.subtotal * (1 - (item.descuentoPorcentaje || 0) / 100);
      total += itemNeto;

      if (item.ivaPorcentaje === 21.0) {
        const net = itemNeto / 1.21;
        net21 += net;
        iva21 += itemNeto - net;
      } else if (item.ivaPorcentaje === 10.5) {
        const net = itemNeto / 1.105;
        net105 += net;
        iva105 += itemNeto - net;
      } else {
        exento += itemNeto;
      }
    });

    const subtotalPreTicket = total;

    let descuentoTicket = 0;
    if (descuentoTicketTipo === 'PORCENTAJE') {
      const pct = Math.min(100, Math.max(0, parseFloat(descuentoTicketValor) || 0));
      descuentoTicket = subtotalPreTicket * (pct / 100);
    } else if (descuentoTicketTipo === 'MONTO') {
      const monto = Math.max(0, parseFloat(descuentoTicketValor) || 0);
      descuentoTicket = Math.min(monto, subtotalPreTicket);
    }

    // El IVA se muestra proporcional (aproximado); el cálculo exacto para la
    // factura lo hace el servidor al confirmar la venta.
    const ratio = subtotalPreTicket > 0 ? (subtotalPreTicket - descuentoTicket) / subtotalPreTicket : 1;
    const subtotal = (net21 + net105 + exento) * ratio;
    const iva = (iva21 + iva105) * ratio;
    const finalTotal = subtotalPreTicket - descuentoTicket;
    const grossTotal = cart.reduce((acc, item) => acc + item.subtotal, 0);

    return {
      subtotal,
      iva,
      total: finalTotal,
      descuentoTotal: grossTotal - finalTotal,
      ivaDetail: {
        iva21,
        iva105,
      },
    };
  };

  const totals = calculateCartTotals();
  // Seña de la orden que se está cobrando: ya entró en la caja, así que se descuenta de lo que paga ahora.
  const senaACuenta = ordenCobro ? Math.min(ordenCobro.sena, totals.total) : 0;
  const aCobrarAhora = Math.max(0, totals.total - senaACuenta);

  const getCartInputValue = (item: any) => {
    if (item.unidad === 'kg') return Math.round(item.cantidad * 1000);
    return item.cantidad;
  };

  const getCartInputUnit = (item: any) => {
    if (item.unidad === 'kg' || item.unidad === 'g') return 'gramos';
    return etiquetaUnidad(item.unidad).toLowerCase();
  };

  const getCartPriceHint = (item: any) => {
    if (item.unidad === 'kg' || item.unidad === 'g') {
      const grams = item.unidad === 'kg' ? item.cantidad * 1000 : item.cantidad;
      return `${Math.round(grams)} g x $${item.precioReferencia.toLocaleString('es-AR')} / kg`;
    }

    return `${item.cantidad} ${etiquetaUnidad(item.unidad).toLowerCase()} x $${item.precioUnitario.toLocaleString('es-AR')}`;
  };

  // ¿Esta venta saldría como factura fiscal a un consumidor final sin identificar
  // por encima del monto de ARCA? (el servidor valida lo mismo)
  const faltaIdentificarComprador = (() => {
    if (tipoComprobanteSeleccionado === 'Factura X') return false;
    const tipoDoc = requiereDatosFiscales
      ? facturacionTipoDoc
      : clienteSel?.tipoDoc || '99';
    return requiereIdentificacion({
      tipoComprobante: requiereDatosFiscales ? tipoComprobanteSeleccionado : 'Factura B',
      tipoDoc,
      total: totals.total,
      umbral: umbralIdentificacion,
    });
  })();

  const handleCheckout = async () => {
    if (cajaCerrada.cerrado) {
      setErrorMessage('La caja de hoy ya tiene Cierre Z emitido. No se pueden registrar más ventas en esta jornada.');
      return;
    }

    if (cart.length === 0) {
      showToast('El carrito de compras está vacío.', 'info');
      return;
    }

    if (requiereDatosFiscales && (!facturacionNroDoc.trim() || !facturacionRazonSocial.trim())) {
      setErrorMessage('Completá documento y razón social para emitir Factura A/B/C.');
      return;
    }

    if (faltaIdentificarComprador) {
      setErrorMessage(mensajeIdentificacion(umbralIdentificacion));
      return;
    }

    setSubmitting(true);
    setErrorMessage('');

    try {
      const response = await fetch('/api/tenant/ventas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clienteId: selectedClienteId,
          formaPago,
          tipoComprobante: tipoComprobanteSeleccionado === 'auto' ? undefined : tipoComprobanteSeleccionado,
          datosFacturacion: requiereDatosFiscales ? {
            tipoDoc: facturacionTipoDoc,
            nroDoc: facturacionNroDoc,
            razonSocial: facturacionRazonSocial,
            condicionIva: facturacionCondicionIva,
            direccion: facturacionDireccion,
            email: facturacionEmail,
          } : undefined,
          // Con una orden: solo lo agregado aparte (las líneas de la orden las arma el servidor)
          items: (ordenCobro ? cart.filter((item) => !esDeOrden(item.productoId)) : cart).map((item) => ({
            productoId: item.productoId,
            cantidad: item.cantidad,
            talle: item.talle || undefined,
            descuentoPorcentaje: item.descuentoPorcentaje || 0,
            ...(item.forzado ? { forzarStock: true } : {}),
          })),
          // Si se cobra una orden de servicio, el servidor usa las líneas de la orden
          ...(ordenCobro ? { ordenServicioId: ordenCobro.id } : {}),
          descuentoTicket: descuentoTicketTipo === 'NINGUNO' ? undefined : {
            tipo: descuentoTicketTipo,
            valor: parseFloat(descuentoTicketValor) || 0,
          },
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Error desconocido al facturar.');
      }

      setSuccessResult({ ...data.venta, senaDescontada: ordenCobro ? Math.min(ordenCobro.sena, Number(data.venta.total)) : 0 });
      if (ordenCobro) {
        // La orden quedó Entregada y vinculada a esta venta
        setOrdenCobro(null);
        ordenClienteRef.current = null;
        window.history.replaceState(null, '', '/dashboard/ventas');
      }
      setCart([]); // Clear cart
      setDescuentoTicketTipo('NINGUNO');
      setDescuentoTicketValor('');
      loadData();  // Reload stock in screen
    } catch (err: any) {
      setErrorMessage(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  // Tarjeta de producto del buscador. En rojo (módulo de maquinaria): sin stock o solo de catálogo.
  const tarjetaProducto = (p: ProductoPOS, variantes?: ProductoPOS[]) => {
    const rojo = !!p.rojo;
    const deshabilitada = cajaCerrada.cerrado || p.soloCatalogo;
    return (
      <div
        key={p.id}
        onClick={() => !cajaCerrada.cerrado && addToCart(p, null, { variantes })}
        className="card pos-product-card"
        title={p.soloCatalogo ? 'Solo en la lista del proveedor: pasalo a Stock para venderlo' : rojo ? 'Sin stock en el sistema' : undefined}
        style={{
          opacity: deshabilitada ? 0.6 : 1,
          cursor: deshabilitada ? 'not-allowed' : 'pointer',
          ...(rojo ? { borderColor: '#fca5a5', backgroundColor: '#fef2f2' } : {}),
        }}
      >
        <div>
          {p.imagenUrl ? (
            <img
              src={p.imagenUrl}
              alt={p.nombre}
              style={{ width: '100%', height: '70px', objectFit: 'cover', borderRadius: 'var(--radius-sm)', marginBottom: '0.5rem' }}
            />
          ) : (
            <div style={{ width: '100%', height: '70px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--bg-tertiary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
              sin foto
            </div>
          )}
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block' }}>
            {p.categoria}
          </span>
          {(p.tipo || p.venderPrimero) && (
            <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 2 }}>
              {p.tipo && <span className="badge badge-info" style={{ fontSize: '0.62rem' }}>{p.tipo}</span>}
              {p.venderPrimero && <span className="badge badge-success" style={{ fontSize: '0.62rem' }}>Vender primero</span>}
            </span>
          )}
          <strong style={{ fontSize: '0.95rem', display: 'block', height: '40px', overflow: 'hidden', textOverflow: 'ellipsis', color: rojo ? '#b91c1c' : undefined }}>
            {p.nombre}
          </strong>
          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block' }}>
            {p.codigo}
            {p.codigoFabricante ? ` · N° parte ${p.codigoFabricante}` : ''}
            {p.ubicacion ? ` · ${p.ubicacion}` : ''}
          </span>
        </div>
        <div>
          <span style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--primary)' }}>
            {getPriceLabel(p)}
          </span>
          <span style={{ fontSize: '0.75rem', color: rojo ? '#b91c1c' : 'var(--text-muted)', display: 'block', fontWeight: rojo ? 600 : 400 }}>
            {p.soloCatalogo ? 'Solo en lista del proveedor' : `Stock: ${parseFloat(p.stockActual).toFixed(3).replace(/\.?0+$/, '')} ${p.unidad}`}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {confirmNode}
      {/* Escáner con varias coincidencias: se elige cuál (nunca se agrega una al azar) */}
      {eleccionEscaner && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: 560 }}>
            <div className="modal-header">
              <h3>El código «{eleccionEscaner.codigo}» es de varios productos</h3>
              <button type="button" onClick={() => setEleccionEscaner(null)} className="btn btn-secondary btn-sm" style={{ padding: '0.25rem 0.5rem' }} aria-label="Cerrar">✕</button>
            </div>
            <div className="modal-body">
              <p style={{ marginTop: 0, fontSize: '0.88rem', color: 'var(--text-muted)' }}>Elegí cuál agregar:</p>
              {eleccionEscaner.opciones.map((o) => (
                <button
                  key={o.id} type="button" className="btn btn-secondary"
                  style={{ display: 'flex', justifyContent: 'space-between', width: '100%', marginBottom: 6, textAlign: 'left', color: o.rojo ? '#b91c1c' : undefined }}
                  onClick={async () => {
                    const elegido = eleccionEscaner;
                    setEleccionEscaner(null);
                    await addToCart(o, null, { variantes: o.grupoId ? elegido.variantes[o.grupoId] : undefined });
                  }}
                >
                  <span>
                    {o.nombre} <code style={{ fontSize: '0.75rem' }}>{o.codigo}</code>
                    {o.tipo && <span className="badge badge-info" style={{ fontSize: '0.62rem', marginLeft: 6 }}>{o.tipo}</span>}
                    {o.venderPrimero && <span className="badge badge-success" style={{ fontSize: '0.62rem', marginLeft: 6 }}>Vender primero</span>}
                    {o.rojo && <span className="badge badge-danger" style={{ fontSize: '0.62rem', marginLeft: 6 }}>{o.soloCatalogo ? 'solo en lista' : 'sin stock'}</span>}
                  </span>
                  <strong>{getPriceLabel(o)}</strong>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {/* Title */}
      <div style={{ marginBottom: '0.75rem' }}>
        <h2 style={{ fontSize: '1.35rem', margin: 0 }}>Facturación en Caja (POS)</h2>
      </div>

      {cajaCerrada.cerrado && (
        <div style={{ padding: '1rem', backgroundColor: '#fee2e2', color: '#b91c1c', borderRadius: 'var(--radius-md)', marginBottom: '1.5rem' }}>
          La caja de hoy ya tiene Cierre Z emitido{cajaCerrada.cerradoAt ? ` el ${new Date(cajaCerrada.cerradoAt).toLocaleString('es-AR')}` : ''}. No se pueden registrar más ventas en esta jornada.
        </div>
      )}

      {loading ? (
        <p style={{ color: 'var(--text-muted)' }}>Cargando caja registradora...</p>
      ) : (
        <div className="pos-layout">
          {/* LEFT: PRODUCTS LIST */}
          <div className="pos-products">
            {/* BARCODE SCANNER BAR */}
            <div
              className="card"
              style={{
                margin: 0,
                padding: '0.6rem 0.85rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                border: scanFeedback?.ok ? '2px solid #22c55e' : scanFeedback ? '2px solid #ef4444' : '2px solid var(--primary)',
              }}
            >
              <ScanBarcode size={22} style={{ color: 'var(--primary)', flex: '0 0 auto' }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <label style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: '0.15rem' }}>
                  Código de barras
                </label>
                <input
                  ref={scannerRef}
                  type="text"
                  className="form-input"
                  style={{ padding: '0.5rem 0.75rem', fontSize: '1.05rem', letterSpacing: '0.05em', fontFamily: 'monospace' }}
                  placeholder="Escanéa el código y presioná Enter para agregar al carrito"
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const code = barcodeInput.trim();
                      setBarcodeInput('');
                      if (code) {
                        addScannedProduct(code);
                      }
                    }
                  }}
                  disabled={cajaCerrada.cerrado}
                  autoComplete="off"
                />
                {(scanError || scanFeedback) && (
                  <span style={{ fontSize: '0.78rem', marginTop: '0.2rem', display: 'block', color: scanFeedback?.ok ? '#15803d' : '#b91c1c' }}>
                    {scanError || scanFeedback?.msg}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setScannerEnabled(!scannerEnabled);
                  if (!scannerEnabled) scannerRef.current?.focus();
                }}
                className="btn btn-secondary btn-sm"
                style={{ flex: '0 0 auto', padding: '0.5rem 0.75rem' }}
                title={scannerEnabled ? 'Apagar escáner global' : 'Encender escáner global'}
              >
                {scannerEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
                <span>{scannerEnabled ? 'On' : 'Off'}</span>
              </button>
            </div>
            <div className="card" style={{ padding: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Search size={18} style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                className="form-input"
                style={{ border: 'none', padding: '0.25rem' }}
                placeholder={conModulo ? 'Buscar por código, nombre, N° de parte, modelo de máquina, ubicación…' : 'Buscar por código, nombre o categoría...'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="pos-products-grid">
              {filas.map((f) =>
                f.tipo === 'grupo' ? (
                  // Variantes de un mismo repuesto: juntas, con "Vender primero" por tipo
                  <div key={`g-${f.grupo.id}`} style={{ gridColumn: '1/-1' }}>
                    <div style={{ fontSize: '0.8rem', fontWeight: 700, margin: '0.25rem 0 0.4rem', color: f.rojo ? '#b91c1c' : 'var(--text-main)' }}>
                      {f.grupo.nombre} · {f.variantes.length} variantes{f.rojo ? ' · sin stock' : ''}
                    </div>
                    <div className="pos-products-grid" style={{ padding: 0, overflow: 'visible' }}>
                      {f.variantes.map((v) => tarjetaProducto(v, f.variantes))}
                    </div>
                  </div>
                ) : (
                  tarjetaProducto(f.producto)
                )
              )}
              {filas.length === 0 && !buscando && (
                <p style={{ gridColumn: '1/-1', textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  {search.trim() ? 'No se encontraron productos con esa búsqueda.' : 'No hay productos disponibles con stock en el inventario.'}
                </p>
              )}
              {paginaBusqueda.page < paginaBusqueda.totalPages && (
                <div style={{ gridColumn: '1/-1', textAlign: 'center' }}>
                  <button type="button" className="btn btn-secondary btn-sm" disabled={buscando} onClick={() => buscarProductos(search, paginaBusqueda.page + 1)}>
                    {buscando ? 'Buscando…' : 'Cargar más'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: BILLING CART */}
          <div className="pos-cart">
            <div className="pos-cart-body">
            <div className="pos-cart-header">
              <h3 style={{ fontSize: '1.05rem', margin: 0 }}>🛒 Carrito</h3>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {conModulo && !ordenCobro && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEligiendoOrden(true)} disabled={cajaCerrada.cerrado}
                    title="Cargar en el carrito una orden de servicio técnico aceptada o terminada">
                    🔧 Cobrar servicio técnico
                  </button>
                )}
                <span className="badge badge-success">{cart.length} {cart.length === 1 ? 'producto' : 'productos'}</span>
              </span>
            </div>

            {ordenCobro && (
              <div style={{ margin: '0.75rem 1rem 0', padding: '0.7rem 0.85rem', background: '#ede9fe', color: '#5b21b6', borderRadius: 'var(--radius-sm)', fontSize: '0.85rem', display: 'flex', gap: '0.5rem', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <span title="Sus repuestos ya se descontaron del stock al aceptar. Podés agregar otros productos a la misma venta. La seña se descuenta de lo que paga ahora.">
                  🔧 Cobrando la <strong>orden N° {ordenCobro.numero}</strong>
                  {ordenCobro.sena > 0 && <> · seña <strong>{formatMoney(ordenCobro.sena)}</strong></>}
                  <span style={{ display: 'block', fontSize: '0.76rem', opacity: 0.85 }}>Podés sumar otros productos a la venta.</span>
                </span>
                <span style={{ display: 'flex', gap: 6 }}>
                  <a href={`/dashboard/servicio/${ordenCobro.id}`} className="btn btn-secondary btn-sm">Ver orden</a>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={cancelarCobroOrden}>Cancelar</button>
                </span>
              </div>
            )}

            {/* Select Customer */}
            <div style={{ padding: '0.6rem 1rem', borderBottom: '1px solid var(--border-color)' }}>
              <label className="form-label" style={{ fontSize: '0.75rem', marginBottom: 4 }}>Cliente</label>
              <SelectorClientePOS
                cliente={clienteSel}
                generico={clienteGenerico}
                onElegir={(c) => { if (!carritoBloqueadoPorOrden()) setClienteSel(c); }}
                disabled={cajaCerrada.cerrado}
              />
            </div>

            {/* Cart Items list: un renglón por producto, con − / + para la cantidad */}
            <div className="pos-cart-items">
              {cart.map((item) => {
                const paso = item.unidad === 'kg' || item.unidad === 'g' ? 100 : 1;
                const valor = Number(getCartInputValue(item)) || 0;
                const talles: string[] = productos.find((p) => p.id === item.productoId)?.talles || [];
                const dias = diasCostoDesactualizado(item.productoId);
                const deOrden = esDeOrden(item.productoId);
                return (
                  <div key={`${item.productoId}-${item.talle || 'sin-talle'}`} className="pos-cart-item">
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.98rem', lineHeight: 1.25 }}>
                        {item.nombre}
                        {deOrden && <span className="badge badge-info" style={{ fontSize: '0.64rem', marginLeft: 6, verticalAlign: 'middle' }}>🔧 de la orden</span>}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 2 }}>{getCartPriceHint(item)}</div>
                      {!deOrden && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: 4, flexWrap: 'wrap' }}>
                        {(item.talle || talles.length > 0) && (
                          <select
                            className="form-select" aria-label={`Talle de ${item.nombre}`}
                            value={item.talle || ''}
                            onChange={(e) => updateCartTalle(item.productoId, item.talle || null, e.target.value)}
                            disabled={cajaCerrada.cerrado}
                            style={{ width: 'auto', padding: '0.15rem 0.45rem', fontSize: '0.78rem' }}
                          >
                            {!talles.includes(item.talle) && item.talle && <option value={item.talle}>{item.talle}</option>}
                            {talles.map((t) => <option key={t} value={t}>Talle {t}</option>)}
                          </select>
                        )}
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                          <input
                            type="number" min="0" max="100" step="1" className="form-input" placeholder="0" aria-label={`Descuento de ${item.nombre}`}
                            value={item.descuentoPorcentaje || ''}
                            onChange={(e) => updateCartDescuento(item.productoId, item.talle || null, e.target.value)}
                            disabled={cajaCerrada.cerrado}
                            style={{ width: 48, padding: '0.15rem 0.3rem', fontSize: '0.76rem', textAlign: 'center' }}
                          />
                          % desc.
                        </label>
                      </div>
                      )}
                      {dias !== null && (
                        <div style={{ fontSize: '0.72rem', color: '#b45309', display: 'flex', alignItems: 'center', gap: 4, marginTop: 3 }}>
                          <Info size={11} /> Costo sin actualizar hace {dias} días: el precio puede estar atrasado.
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                      {deOrden ? (
                        <span style={{ fontSize: '0.85rem', fontWeight: 700 }}>× {item.cantidad}</span>
                      ) : (
                      <div className="pos-stepper">
                        <button
                          type="button" aria-label={`Uno menos de ${item.nombre}`}
                          disabled={cajaCerrada.cerrado || valor - paso <= 0}
                          onClick={() => updateCartQty(item.productoId, item.talle || null, String(valor - paso))}
                        >−</button>
                        <input
                          type="number" min="1" aria-label={`Cantidad de ${item.nombre}`}
                          value={getCartInputValue(item)}
                          onChange={(e) => updateCartQty(item.productoId, item.talle || null, e.target.value)}
                          disabled={cajaCerrada.cerrado}
                        />
                        <button
                          type="button" aria-label={`Uno más de ${item.nombre}`}
                          disabled={cajaCerrada.cerrado}
                          onClick={() => updateCartQty(item.productoId, item.talle || null, String(valor + paso))}
                        >+</button>
                      </div>
                      )}
                      {item.unidad !== 'unidad' && <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{getCartInputUnit(item)}</span>}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontWeight: 800, fontSize: '1.05rem', color: 'var(--primary)' }}>
                            ${(item.subtotal * (1 - (item.descuentoPorcentaje || 0) / 100)).toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                          </div>
                          {item.descuentoPorcentaje > 0 && (
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textDecoration: 'line-through' }}>
                              ${item.subtotal.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                            </div>
                          )}
                        </div>
                        {!deOrden && <button
                          type="button" aria-label={`Quitar ${item.nombre}`} title="Quitar del carrito"
                          onClick={() => removeFromCart(item.productoId, item.talle || null)}
                          className="btn btn-secondary btn-sm"
                          style={{ padding: '0.35rem', border: 'none', color: '#ef4444', background: 'transparent' }}
                          disabled={cajaCerrada.cerrado}
                        >
                          <Trash2 size={16} />
                        </button>}
                      </div>
                    </div>
                  </div>
                );
              })}
              {cart.length === 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flex: 1, opacity: 0.5, textAlign: 'center' }}>
                  <ShoppingCart size={40} style={{ marginBottom: '0.75rem' }} />
                  <p style={{ margin: 0 }}>Carrito vacío</p>
                  <p style={{ margin: '0.25rem 0 0', fontSize: '0.82rem' }}>Escaneá un código o tocá un producto de la izquierda.</p>
                </div>
              )}
            </div>

            {/* Cobro: siempre a la vista (no se mueve con la lista) */}
            <div className="pos-cart-summary">
              <div className="pos-cart-summary-scroll">
              <div className="pos-pago-grid" role="radiogroup" aria-label="Forma de pago">
                {FORMAS_PAGO_POS.map((f) => (
                  <button
                    key={f.valor} type="button" role="radio" aria-checked={formaPago === f.valor}
                    className={`pos-pago${formaPago === f.valor ? ' activo' : ''}`}
                    onClick={() => cambiarFormaPago(f.valor)}
                    disabled={cajaCerrada.cerrado}
                  >
                    <span aria-hidden="true">{f.icono}</span> {f.etiqueta}
                  </button>
                ))}
              </div>
              {hayPrecioLista && (
                <div style={{ fontSize: '0.76rem', color: cobraPrecioLista(formaPago) ? '#b45309' : '#15803d' }}>
                  {cobraPrecioLista(formaPago) ? `Con ${formaPago.toLowerCase()} se cobra el precio de lista.` : 'En efectivo se cobra el precio de efectivo.'}
                </div>
              )}

              {/* Lo que se usa poco: comprobante, descuento al total, neto e IVA */}
              <button
                type="button" className="pos-opciones-toggle" aria-expanded={opcionesAbiertas}
                onClick={() => setVerOpciones((v) => !v)}
              >
                <span>
                  {tipoComprobanteSeleccionado === 'auto' ? 'Factura automática' : tipoComprobanteSeleccionado === 'Factura X' ? 'Ticket X (no fiscal)' : tipoComprobanteSeleccionado}
                  {descuentoTicketTipo !== 'NINGUNO' && Number(descuentoTicketValor) > 0
                    ? ` · desc. ${descuentoTicketTipo === 'PORCENTAJE' ? `${descuentoTicketValor}%` : `$${descuentoTicketValor}`}`
                    : ''}
                </span>
                <span style={{ color: 'var(--primary)', fontWeight: 600 }}>{opcionesAbiertas ? 'Menos opciones ▲' : 'Más opciones ▼'}</span>
              </button>

              {opcionesAbiertas && (
                <div className="pos-opciones">
                  <div className="form-group">
                    <label className="form-label" style={{ fontSize: '0.78rem' }}>Tipo de comprobante</label>
                    <select
                      className="form-select"
                      style={{ padding: '0.45rem 0.7rem', fontSize: '0.88rem' }}
                      value={tipoComprobanteSeleccionado}
                      onChange={(e) => setTipoComprobanteSeleccionado(e.target.value)}
                      disabled={cajaCerrada.cerrado}
                    >
                      <option value="auto">📄 AFIP Fiscal (Automático A/B/C)</option>
                      <option value="Factura A">Factura A</option>
                      <option value="Factura B">Factura B</option>
                      <option value="Factura C">Factura C</option>
                      <option value="Factura X">❌ Ticket X (No Fiscal / Factura X)</option>
                    </select>
                  </div>

                  {requiereDatosFiscales && (
                    <div style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', padding: '0.75rem', backgroundColor: 'var(--bg-secondary)' }}>
                      <strong style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.65rem' }}>Datos fiscales del receptor</strong>
                      <div style={{ display: 'grid', gridTemplateColumns: '0.8fr 1.2fr', gap: '0.5rem', marginBottom: '0.5rem' }}>
                        <select
                          className="form-select"
                          value={facturacionTipoDoc}
                          onChange={(e) => setFacturacionTipoDoc(e.target.value)}
                          disabled={cajaCerrada.cerrado || tipoComprobanteSeleccionado === 'Factura A'}
                        >
                          <option value="CUIT">CUIT</option>
                          <option value="DNI">DNI</option>
                          <option value="99">Sin identificar</option>
                        </select>
                        <input
                          className="form-input"
                          placeholder={facturacionTipoDoc === 'CUIT' ? 'CUIT sin guiones' : 'Número documento'}
                          value={facturacionNroDoc}
                          onChange={(e) => setFacturacionNroDoc(e.target.value)}
                          disabled={cajaCerrada.cerrado}
                        />
                      </div>
                      <input
                        className="form-input"
                        placeholder="Razón social / Nombre completo"
                        value={facturacionRazonSocial}
                        onChange={(e) => setFacturacionRazonSocial(e.target.value)}
                        disabled={cajaCerrada.cerrado}
                        style={{ marginBottom: '0.5rem' }}
                      />
                      <select
                        className="form-select"
                        value={facturacionCondicionIva}
                        onChange={(e) => setFacturacionCondicionIva(e.target.value)}
                        disabled={cajaCerrada.cerrado || tipoComprobanteSeleccionado === 'Factura A'}
                        style={{ marginBottom: '0.5rem' }}
                      >
                        <option value="Consumidor Final">Consumidor Final</option>
                        <option value="Responsable Inscripto">Responsable Inscripto</option>
                        <option value="Monotributista">Monotributista</option>
                        <option value="Exento">Exento</option>
                      </select>
                      <input
                        className="form-input"
                        placeholder="Dirección fiscal (opcional)"
                        value={facturacionDireccion}
                        onChange={(e) => setFacturacionDireccion(e.target.value)}
                        disabled={cajaCerrada.cerrado}
                        style={{ marginBottom: '0.5rem' }}
                      />
                      <input
                        className="form-input"
                        type="email"
                        placeholder="Email (opcional)"
                        value={facturacionEmail}
                        onChange={(e) => setFacturacionEmail(e.target.value)}
                        disabled={cajaCerrada.cerrado}
                      />
                      <p style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '0.5rem' }}>
                        Si el documento ya existe, se usa el cliente registrado; si no existe, se crea automáticamente.
                      </p>
                    </div>
                  )}

                  <div className="form-group">
                    <label className="form-label" style={{ fontSize: '0.78rem' }}>Descuento sobre el total</label>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <select
                        className="form-select"
                        style={{ padding: '0.45rem 0.6rem', fontSize: '0.85rem', flex: '1 1 auto' }}
                        value={descuentoTicketTipo}
                        onChange={(e) => setDescuentoTicketTipo(e.target.value as any)}
                        disabled={cajaCerrada.cerrado}
                      >
                        <option value="NINGUNO">Sin descuento</option>
                        <option value="PORCENTAJE">% Porcentaje</option>
                        <option value="MONTO">$ Monto fijo</option>
                      </select>
                      {descuentoTicketTipo !== 'NINGUNO' && (
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          className="form-input"
                          placeholder={descuentoTicketTipo === 'PORCENTAJE' ? '%' : '$'}
                          value={descuentoTicketValor}
                          onChange={(e) => setDescuentoTicketValor(e.target.value)}
                          disabled={cajaCerrada.cerrado}
                          style={{ width: '90px', padding: '0.45rem 0.6rem', fontSize: '0.85rem' }}
                        />
                      )}
                    </div>
                  </div>

                  <div style={{ fontSize: '0.82rem', display: 'flex', flexDirection: 'column', gap: '0.2rem', color: 'var(--text-muted)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Neto gravado:</span>
                      <span>${totals.subtotal.toFixed(2)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>IVA:</span>
                      <span>${totals.iva.toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              )}

              {totals.descuentoTotal > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#15803d', fontWeight: 700, fontSize: '0.9rem' }}>
                  <span>Descuento:</span>
                  <span>-${totals.descuentoTotal.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</span>
                </div>
              )}

              {/* Cobro de una orden con seña: se factura el total y se cobra la diferencia. */}
              {senaACuenta > 0 && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem' }}>
                    <span>Total de la factura:</span>
                    <span style={{ fontWeight: 600 }}>${totals.total.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', color: '#15803d', fontWeight: 700 }}>
                    <span>Seña ya cobrada{ordenCobro?.senaFormaPago ? ` (${ordenCobro.senaFormaPago})` : ''}:</span>
                    <span>-${senaACuenta.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</span>
                  </div>
                </>
              )}

              {faltaIdentificarComprador && (
                <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'flex-start', padding: '0.55rem 0.7rem', backgroundColor: '#fef3c7', color: '#92400e', borderRadius: 'var(--radius-sm)', fontSize: '0.8rem' }}>
                  <Info size={15} style={{ flex: '0 0 auto', marginTop: '0.1rem' }} />
                  <span>{mensajeIdentificacion(umbralIdentificacion)} Elegí un cliente con documento o cargá sus datos en &quot;Más opciones&quot;.</span>
                </div>
              )}

              </div>
            </div>
            </div>
            <div className="pos-cart-footer">
              <button
                onClick={handleCheckout}
                className="btn btn-primary btn-lg pos-checkout-button"
                disabled={submitting || cart.length === 0 || cajaCerrada.cerrado}
              >
                {cajaCerrada.cerrado ? 'Caja cerrada por Cierre Z' : submitting ? 'Emitiendo comprobante…' : (
                  <>
                    <span>{senaACuenta > 0 ? 'Cobrar ahora' : 'Cobrar'}</span>
                    <span style={{ fontSize: '1.45rem', fontWeight: 800 }}>
                      ${(senaACuenta > 0 ? aCobrarAhora : totals.total).toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {eligiendoOrden && <ElegirOrdenCobro onElegir={elegirOrden} onCerrar={() => setEligiendoOrden(false)} />}

      {/* CHECKOUT SUCCESS MODAL */}
      {successResult && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ borderColor: 'var(--primary)' }}>
            <div className="modal-header" style={{ backgroundColor: 'var(--primary-light)' }}>
              <h3 style={{ color: 'var(--primary-hover)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <CheckCircle2 size={20} />
                <span>Comprobante Autorizado</span>
              </h3>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ textAlign: 'center', padding: '1rem 0' }}>
                <span className="badge badge-success" style={{ fontSize: '1rem', padding: '0.5rem 1rem' }}>
                  {successResult.tipoComprobante} Nº {successResult.puntoVenta.toString().padStart(4, '0')}-{successResult.numeroComprobante.toString().padStart(8, '0')}
                </span>
                {successResult.estado === 'DEMO' && (
                  <div className="badge badge-warning" style={{ display: 'block', width: 'fit-content', margin: '0.75rem auto 0', fontSize: '0.75rem' }}>
                    ⚠️ DEMO - NO VALIDO FISCALMENTE
                  </div>
                )}
              </div>

              <div style={{ backgroundColor: 'var(--bg-tertiary)', padding: '1rem', borderRadius: 'var(--radius-md)', fontSize: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <div>Cliente: <strong>{successResult.cliente?.razonSocial || 'Consumidor Final'}</strong></div>
                <div>Forma de Pago: <strong>{successResult.formaPago}</strong></div>
                <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '0.5rem', marginTop: '0.5rem' }}>
                  Total Facturado: <strong style={{ color: 'var(--primary)', fontSize: '1.05rem' }}>${parseFloat(successResult.total).toLocaleString('es-AR')}</strong>
                </div>
                {successResult.senaDescontada > 0 && (
                  <>
                    <div style={{ color: '#15803d' }}>Seña ya cobrada: <strong>-${Number(successResult.senaDescontada).toLocaleString('es-AR')}</strong></div>
                    <div>Cobrado ahora: <strong style={{ fontSize: '1.05rem' }}>${Math.max(0, parseFloat(successResult.total) - successResult.senaDescontada).toLocaleString('es-AR')}</strong></div>
                  </>
                )}
              </div>

              {successResult.cae && (
                <div style={{ border: '1px dashed var(--border-color)', padding: '1rem', borderRadius: 'var(--radius-md)', fontSize: '0.85rem' }}>
                  <div>🔑 Código CAE: <strong>{successResult.cae}</strong></div>
                  <div>📅 Vencimiento CAE: <strong>{new Date(successResult.caeVencimiento).toLocaleDateString('es-AR')}</strong></div>
                  {successResult.mensajeAfip && (
                    <div style={{ marginTop: '0.5rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                      Respuesta: {successResult.mensajeAfip}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="modal-footer" style={{ display: 'flex', gap: '0.5rem' }}>
              <a
                href={`/dashboard/ventas/${successResult.id}/print`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-secondary"
                style={{ flex: 1, textAlign: 'center', textDecoration: 'none', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.25rem' }}
              >
                🖨️ Imprimir
              </a>
              <button
                onClick={() => {
                  setSuccessResult(null);
                  setTipoComprobanteSeleccionado('auto'); // Reset selection
                }}
                className="btn btn-primary"
                style={{ flex: 1 }}
              >
                Continuar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ERROR / REJECTION MODAL */}
      {errorMessage && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ borderColor: '#ef4444' }}>
            <div className="modal-header" style={{ backgroundColor: '#fee2e2' }}>
              <h3 style={{ color: '#b91c1c', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <AlertOctagon size={20} />
                <span>Rechazo de Facturación</span>
              </h3>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <p style={{ fontWeight: 500, fontSize: '0.95rem' }}>
                El comprobante no pudo ser autorizado por la siguiente razón:
              </p>
              <div style={{
                padding: '1.25rem',
                backgroundColor: '#fbf5f5',
                color: '#b91c1c',
                border: '1px solid #fee2e2',
                borderRadius: 'var(--radius-md)',
                fontSize: '0.9rem',
                fontFamily: 'monospace',
                whiteSpace: 'pre-wrap'
              }}>
                {errorMessage}
              </div>

              <div style={{
                fontSize: '0.8rem',
                color: 'var(--text-muted)',
                backgroundColor: 'var(--bg-tertiary)',
                padding: '0.85rem',
                borderRadius: 'var(--radius-md)',
                borderLeft: '4px solid #94a3b8'
              }}>
                💡 Tip: Si el error menciona certificados vencidos o problemas de WSAA, dirigite a la sección <strong>Configuración AFIP</strong> para verificar el estado de las credenciales de tu local.
              </div>
            </div>
            <div className="modal-footer">
              <button
                onClick={() => setErrorMessage('')}
                className="btn btn-danger"
                style={{ width: '100%' }}
              >
                Volver a la Caja
              </button>
            </div>
          </div>
        </div>
      )}
      {/* MODAL: ELEGIR TALLE ANTES DE AGREGAR AL CARRITO */}
      {pendingTalleProduct && (
        <div className="modal-overlay" onClick={() => setPendingTalleProduct(null)}>
          <div className="modal-content" style={{ maxWidth: '430px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Elegí el talle</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ border: 'none', padding: '0.25rem 0.5rem' }}
                onClick={() => setPendingTalleProduct(null)}
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              <p style={{ marginBottom: '1rem', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                <strong style={{ color: 'var(--text-primary)' }}>{pendingTalleProduct.nombre}</strong>
                <br />
                ¿Qué talle se lleva el cliente?
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                {(pendingTalleProduct.talles || []).map((t: string) => (
                  <button
                    key={t}
                    type="button"
                    className="btn btn-secondary"
                    style={{ minWidth: '56px', fontWeight: 700 }}
                    onClick={() => {
                      addToCart(pendingTalleProduct, t);
                      setPendingTalleProduct(null);
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* IN-SCREEN TOAST NOTIFICATION */}
      {toast && (
        <div className="pos-toast" role="alert" aria-live="assertive">
          <div className={`pos-toast-inner ${toast.type === 'error' ? 'pos-toast-error' : 'pos-toast-info'}`}>
            {toast.type === 'error' ? (
              <AlertOctagon size={18} style={{ flex: '0 0 auto' }} />
            ) : (
              <Info size={18} style={{ flex: '0 0 auto' }} />
            )}
            <span>{toast.msg}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="pos-toast-close"
              aria-label="Cerrar aviso"
            >
              ×
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
