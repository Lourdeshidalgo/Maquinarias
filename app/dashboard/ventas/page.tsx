'use client';

import { useState, useEffect, useRef } from 'react';
import { ShoppingCart, Search, Trash2, CheckCircle2, AlertOctagon, ScanBarcode, Volume2, VolumeX, Info } from 'lucide-react';
import { playBeepSuccess, playBeepError } from '@/lib/sound';
import { formatMoney, todayArgentina } from '@/lib/format';
import SelectorClientePOS, { type ClientePOS } from '@/components/ventas/SelectorClientePOS';
import { requiereIdentificacion, mensajeIdentificacion } from '@/lib/identificacion';

export default function PosPage() {
  const [productos, setProductos] = useState<any[]>([]);
  const [productosCargadosAt, setProductosCargadosAt] = useState(0); // para calcular la antigüedad del costo sin Date.now() en el render
  const [search, setSearch] = useState('');
  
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

  const loadData = async () => {
    try {
      const [prodRes, cliRes, cierreRes] = await Promise.all([
        fetch('/api/tenant/productos'),
        fetch('/api/tenant/clientes?generico=1'),
        fetch(`/api/tenant/cierre-z?fecha=${todayArgentina()}`),
      ]);
      
      const prodData = await prodRes.json();
      const cliData = await cliRes.json();
      const cierreData = await cierreRes.json().catch(() => null);

      setProductos(Array.isArray(prodData) ? prodData : []);
      setProductosCargadosAt(Date.now());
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

  const getEffectiveUnitPrice = (product: any) => {
    const price = parseFloat(product.precioVenta);
    return product.unidad === 'g' ? price / 1000 : price;
  };

  const getPriceLabel = (product: any) => {
    const price = parseFloat(product.precioVenta).toLocaleString('es-AR');
    if (product.unidad === 'g') return `$${price} / kg`;
    if (product.unidad === 'kg') return `$${price} / kg`;
    return `$${price} / unidad`;
  };

  useEffect(() => {
    loadData();
  }, []);

  // ?orden=ID: cargar una orden de servicio técnico para cobrarla (solo con el módulo
  // "Maquinaria y repuestos"; sin él se ignora el parámetro y no aparece nada del cobro).
  useEffect(() => {
    const ordenId = new URLSearchParams(window.location.search).get('orden');
    if (!ordenId) return;
    (async () => {
      try {
        const sesion = await fetch('/api/auth/session').then((r) => r.json()).catch(() => null);
        if (!sesion?.user?.empresa?.moduloMaquinaria) {
          window.history.replaceState(null, '', '/dashboard/ventas');
          return;
        }
        const r = await fetch(`/api/tenant/servicio/ordenes/${ordenId}`);
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'No se encontró la orden.');
        const o = d.orden;
        if (o.venta) throw new Error(`La orden N° ${o.numero} ya fue cobrada.`);
        if (!['ACEPTADO', 'EN_REPARACION', 'EN_ESPERA', 'LISTO', 'SIN_REPARACION'].includes(o.estado)) throw new Error(`La orden N° ${o.numero} todavía no fue aceptada por el cliente.`);
        setCart(o.items.map((i: { id: string; productoId: string | null; descripcion: string; cantidad: number; precioUnitario: number; ivaPorcentaje: number }) => ({
          productoId: i.productoId ?? `servicio-${i.id}`, // la mano de obra no es un producto del catálogo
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
      } catch (e) {
        setErrorMessage((e as Error).message);
      }
    })();
  }, []);

  const cancelarCobroOrden = () => {
    setOrdenCobro(null);
    ordenClienteRef.current = null;
    setClienteSel(clienteGenerico);
    setCart([]);
    window.history.replaceState(null, '', '/dashboard/ventas');
  };

  // Mientras se cobra una orden, el carrito no se edita (las líneas vienen de la orden).
  const carritoBloqueadoPorOrden = () => {
    if (!ordenCobro) return false;
    showToast(`Estás cobrando la orden N° ${ordenCobro.numero}: los ítems vienen de la orden. Para cambiarlos, editá la orden.`);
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

  const addToCart = (product: any, talle?: string | null) => {
    if (carritoBloqueadoPorOrden()) return;
    if (cajaCerrada.cerrado) {
      showToast('La caja de hoy ya tiene Cierre Z emitido. No se pueden registrar más ventas en esta jornada.');
      return;
    }

    // Si el producto tiene talles y todavía no se eligió uno, pedirlo primero.
    if (!talle && Array.isArray(product.talles) && product.talles.length > 0) {
      setPendingTalleProduct(product);
      return;
    }

    const talleFinal = talle || null;
    const existing = cart.find((item) => item.productoId === product.id && (item.talle || null) === talleFinal);
    const availableStock = product.stockActual;

    if (existing) {
      const nextQty = existing.cantidad + (product.unidad === 'g' ? 100 : product.unidad === 'kg' ? 0.1 : 1);
      if (nextQty > availableStock) {
        showToast(`No podés agregar más de este producto. Stock disponible: ${availableStock} ${product.unidad}`);
        return;
      }
      setCart(
        cart.map((item) =>
          item.productoId === product.id && (item.talle || null) === talleFinal
            ? { ...item, cantidad: nextQty, subtotal: nextQty * item.precioUnitario }
            : item
        )
      );
    } else {
      const initialQty = product.unidad === 'g' ? 100 : product.unidad === 'kg' ? 0.1 : 1;
      if (initialQty > availableStock) {
        showToast(`Stock insuficiente. Disponible: ${availableStock} ${product.unidad}`);
        return;
      }
      setCart([
        ...cart,
        {
          productoId: product.id,
          nombre: product.nombre,
          unidad: product.unidad,
          talle: talleFinal,
          precioUnitario: getEffectiveUnitPrice(product),
          precioReferencia: parseFloat(product.precioVenta),
          ivaPorcentaje: parseFloat(product.ivaPorcentaje),
          cantidad: initialQty,
          subtotal: initialQty * getEffectiveUnitPrice(product),
        },
      ]);
    }
  };

  // Permite cambiar el talle de un ítem ya cargado en el carrito.
  const updateCartTalle = (productoId: string, talleActual: string | null, nuevoTalle: string) => {
    if (carritoBloqueadoPorOrden()) return;
    setCart(
      cart.map((item) =>
        item.productoId === productoId && (item.talle || null) === talleActual
          ? { ...item, talle: nuevoTalle }
          : item
      )
    );
  };

  const removeFromCart = (productoId: string, talleActual?: string | null) => {
    if (carritoBloqueadoPorOrden()) return;
    setCart(cart.filter((item) => !(item.productoId === productoId && (item.talle || null) === (talleActual || null))));
  };

  const findProductByCode = (code: string) => {
    return productos.find((p) =>
      p.codigo.trim() === code.trim() ||
      (p.codigos || []).some((c: any) => (c.codigo || '').trim() === code.trim())
    );
  };

  const flashFeedback = (ok: boolean, msg: string) => {
    setScanFeedback({ ok, msg });
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => setScanFeedback(null), 2800);
  };

  const addScannedProduct = (code: string) => {
    if (cajaCerrada.cerrado) {
      setScanError('La caja de hoy ya tiene Cierre Z emitido.');
      playBeepError();
      return;
    }

    setScanError('');

    const product = findProductByCode(code);
    if (!product) {
      setScanError(`Producto no encontrado con código "${code}".`);
      playBeepError();
      flashFeedback(false, `Código "${code}" no encontrado`);
      return;
    }

    addToCart(product);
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
    if (carritoBloqueadoPorOrden()) return;
    const item = cart.find((i) => i.productoId === productoId && (i.talle || null) === talleActual);
    const originalProd = productos.find((p) => p.id === productoId);
    const enteredQty = parseFloat(value);
    const qty = item?.unidad === 'kg' ? enteredQty / 1000 : enteredQty;
    if (isNaN(qty) || qty <= 0) return;

    if (item && originalProd) {
      if (qty > originalProd.stockActual) {
        showToast(`Stock insuficiente. Disponible: ${originalProd.stockActual} ${originalProd.unidad}`);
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
    if (carritoBloqueadoPorOrden()) return;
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

  const getCartInputValue = (item: any) => {
    if (item.unidad === 'kg') return Math.round(item.cantidad * 1000);
    return item.cantidad;
  };

  const getCartInputUnit = (item: any) => {
    if (item.unidad === 'kg' || item.unidad === 'g') return 'gramos';
    return item.unidad;
  };

  const getCartPriceHint = (item: any) => {
    if (item.unidad === 'kg' || item.unidad === 'g') {
      const grams = item.unidad === 'kg' ? item.cantidad * 1000 : item.cantidad;
      return `${Math.round(grams)} g x $${item.precioReferencia.toLocaleString('es-AR')} / kg`;
    }

    return `${item.cantidad} ${item.unidad} x $${item.precioUnitario.toLocaleString('es-AR')}`;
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
          items: cart.map((item) => ({
            productoId: item.productoId,
            cantidad: item.cantidad,
            talle: item.talle || undefined,
            descuentoPorcentaje: item.descuentoPorcentaje || 0,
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

      setSuccessResult(data.venta);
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

  const filteredProducts = productos.filter((p) => {
    const term = search.toLowerCase();
    const stock = parseFloat(p.stockActual);
    const altCodes = (p.codigos || []).map((c: any) => (c.codigo || '').toLowerCase());
    return (
      stock > 0 && // Only show items with stock available to sell
      (p.nombre.toLowerCase().includes(term) ||
        p.codigo.toLowerCase().includes(term) ||
        altCodes.some((c: string) => c.includes(term)) ||
        p.categoria.toLowerCase().includes(term))
    );
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Title */}
      <div style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.75rem', marginBottom: '0.25rem' }}>Facturación en Caja (POS)</h2>
        <p style={{ color: 'var(--text-muted)' }}>Carga el carrito de compras del cliente y emite comprobantes oficiales.</p>
      </div>

      {cajaCerrada.cerrado && (
        <div style={{ padding: '1rem', backgroundColor: '#fee2e2', color: '#b91c1c', borderRadius: 'var(--radius-md)', marginBottom: '1.5rem' }}>
          La caja de hoy ya tiene Cierre Z emitido{cajaCerrada.cerradoAt ? ` el ${new Date(cajaCerrada.cerradoAt).toLocaleString('es-AR')}` : ''}. No se pueden registrar más ventas en esta jornada.
        </div>
      )}

      {/* BARCODE SCANNER BAR */}
      <div
        className="card"
        style={{
          marginBottom: '1rem',
          padding: '0.85rem 1rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          border: scanFeedback?.ok ? '2px solid #22c55e' : scanFeedback ? '2px solid #ef4444' : '2px solid var(--primary)',
        }}
      >
        <ScanBarcode size={22} style={{ color: 'var(--primary)', flex: '0 0 auto' }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <label style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: '0.15rem' }}>
            Lector de Código de Barras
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

      {loading ? (
        <p style={{ color: 'var(--text-muted)' }}>Cargando caja registradora...</p>
      ) : (
        <div className="pos-layout">
          {/* LEFT: PRODUCTS LIST */}
          <div className="pos-products">
            <div className="card" style={{ padding: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Search size={18} style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                className="form-input"
                style={{ border: 'none', padding: '0.25rem' }}
                placeholder="Buscar por código, nombre o categoría..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="pos-products-grid">
              {filteredProducts.map((p) => (
                <div
                  key={p.id}
                  onClick={() => addToCart(p)}
                  className="card pos-product-card"
                  style={{ opacity: cajaCerrada.cerrado ? 0.55 : 1, cursor: cajaCerrada.cerrado ? 'not-allowed' : 'pointer' }}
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
                    <strong style={{ fontSize: '0.95rem', display: 'block', height: '40px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {p.nombre}
                    </strong>
                  </div>
                  <div>
                    <span style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--primary)' }}>
                      {getPriceLabel(p)}
                    </span>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block' }}>
                      Stock: {parseFloat(p.stockActual).toFixed(3).replace(/\.?0+$/, '')} {p.unidad}
                    </span>
                  </div>
                </div>
              ))}
              {filteredProducts.length === 0 && (
                <p style={{ gridColumn: '1/-1', textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  No hay productos disponibles con stock en el inventario.
                </p>
              )}
            </div>
          </div>

          {/* RIGHT: BILLING CART */}
          <div className="pos-cart">
            <div className="pos-cart-header">
              <h3 style={{ fontSize: '1.1rem' }}>🛒 Carrito de Compra</h3>
              <span className="badge badge-success">{cart.length} items</span>
            </div>

            {ordenCobro && (
              <div style={{ margin: '0.75rem 1rem 0', padding: '0.7rem 0.85rem', background: '#ede9fe', color: '#5b21b6', borderRadius: 'var(--radius-sm)', fontSize: '0.85rem', display: 'flex', gap: '0.5rem', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <span>
                  🔧 Cobrando la <strong>orden de servicio N° {ordenCobro.numero}</strong>. Los repuestos ya se descontaron del stock al aceptar.
                  {ordenCobro.sena > 0 && (
                    <span style={{ display: 'block', marginTop: 4 }}>
                      Seña ya cobrada: <strong>{formatMoney(ordenCobro.sena)}</strong>{ordenCobro.senaFormaPago ? ` (${ordenCobro.senaFormaPago})` : ''}.
                      {' '}Se factura el total, pero el cliente paga ahora <strong>{formatMoney(Math.max(0, cart.reduce((a, i) => a + i.subtotal, 0) - ordenCobro.sena))}</strong>.
                    </span>
                  )}
                </span>
                <span style={{ display: 'flex', gap: 6 }}>
                  <a href={`/dashboard/servicio/${ordenCobro.id}`} className="btn btn-secondary btn-sm">Ver orden</a>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={cancelarCobroOrden}>Cancelar</button>
                </span>
              </div>
            )}

            {/* Select Customer */}
            <div style={{ padding: '1rem', borderBottom: '1px solid var(--border-color)' }}>
              <label className="form-label">Cliente Receptor</label>
              <SelectorClientePOS
                cliente={clienteSel}
                generico={clienteGenerico}
                onElegir={(c) => { if (!carritoBloqueadoPorOrden()) setClienteSel(c); }}
                disabled={cajaCerrada.cerrado}
              />
            </div>

            {/* Cart Items list */}
            <div className="pos-cart-items">
              {cart.map((item) => (
                <div key={`${item.productoId}-${item.talle || 'sin-talle'}`} className="pos-cart-item" style={{ alignItems: 'stretch', gap: '0.75rem', padding: '0.9rem 0' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ fontWeight: 800, fontSize: '1.05rem', display: 'block', color: 'var(--text-primary)' }}>
                      {item.nombre}
                    </span>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'block', marginTop: '0.15rem' }}>
                      {item.unidad === 'g' || item.unidad === 'kg'
                        ? `$${item.precioReferencia.toLocaleString('es-AR')} / kg`
                        : `$${item.precioUnitario.toLocaleString('es-AR')} / ${item.unidad}`}
                    </span>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'block', marginTop: '0.25rem' }}>
                      {getCartPriceHint(item)}
                    </span>
                    {(() => {
                      const dias = diasCostoDesactualizado(item.productoId);
                      return dias !== null ? (
                        <span style={{ fontSize: '0.75rem', color: '#b45309', display: 'flex', alignItems: 'center', gap: 4, marginTop: '0.25rem' }}>
                          <Info size={12} /> Costo sin actualizar hace {dias} días: el precio puede estar atrasado.
                        </span>
                      ) : null;
                    })()}
                    {(item.talle || (productos.find((p) => p.id === item.productoId)?.talles || []).length > 0) && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.35rem' }}>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Talle</span>
                        <select
                          className="form-select"
                          value={item.talle || ''}
                          onChange={(e) => updateCartTalle(item.productoId, item.talle || null, e.target.value)}
                          disabled={cajaCerrada.cerrado}
                          style={{ width: 'auto', padding: '0.2rem 0.5rem', fontSize: '0.8rem' }}
                        >
                          {!(productos.find((p) => p.id === item.productoId)?.talles || []).includes(item.talle) && item.talle && (
                            <option value={item.talle}>{item.talle}</option>
                          )}
                          {(productos.find((p) => p.id === item.productoId)?.talles || []).map((t: string) => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.35rem', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '1rem', color: 'var(--primary)', fontWeight: 900 }}>
                        ${(item.subtotal * (1 - (item.descuentoPorcentaje || 0) / 100)).toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                      </span>
                      {item.descuentoPorcentaje > 0 && (
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textDecoration: 'line-through' }}>
                          ${item.subtotal.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                        </span>
                      )}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="1"
                          className="form-input"
                          placeholder="0"
                          value={item.descuentoPorcentaje || ''}
                          onChange={(e) => updateCartDescuento(item.productoId, item.talle || null, e.target.value)}
                          disabled={cajaCerrada.cerrado}
                          style={{ width: '56px', padding: '0.25rem 0.4rem', fontSize: '0.75rem', textAlign: 'center' }}
                        />
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>% off</span>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'stretch', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', alignItems: 'stretch', minWidth: '124px' }}>
                      <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Cantidad</label>
                      <input
                        type="number"
                        step={item.unidad === 'unidad' ? '1' : '1'}
                        min="1"
                        className="form-input"
                        style={{ width: '124px', padding: '0.65rem 0.75rem', textAlign: 'center', fontSize: '1.15rem', fontWeight: 800 }}
                        value={getCartInputValue(item)}
                        onChange={(e) => updateCartQty(item.productoId, item.talle || null, e.target.value)}
                        disabled={cajaCerrada.cerrado}
                      />
                      <span style={{ fontSize: '0.8rem', color: 'var(--primary)', fontWeight: 800, textAlign: 'center' }}>{getCartInputUnit(item)}</span>
                    </div>
                    <button
                      onClick={() => removeFromCart(item.productoId, item.talle || null)}
                      className="btn btn-secondary btn-sm"
                      style={{ padding: '0.4rem', border: 'none', color: '#ef4444' }}
                      disabled={cajaCerrada.cerrado}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
              {cart.length === 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flex: 1, opacity: 0.5 }}>
                  <ShoppingCart size={48} style={{ marginBottom: '1rem' }} />
                  <p>Carrito de compras vacío</p>
                </div>
              )}
            </div>

            {/* Cart checkout Summary */}
            <div className="pos-cart-summary">
              {/* Payment Method */}
              <div className="form-group" style={{ marginBottom: '0.75rem' }}>
                <label className="form-label" style={{ fontSize: '0.8rem' }}>Forma de Pago</label>
                <select
                  className="form-select"
                  style={{ padding: '0.5rem 0.75rem', fontSize: '0.9rem' }}
                  value={formaPago}
                  onChange={(e) => setFormaPago(e.target.value)}
                  disabled={cajaCerrada.cerrado}
                >
                  <option value="Efectivo">💵 Efectivo</option>
                  <option value="Tarjeta">💳 Tarjeta (Crédito/Débito)</option>
                  <option value="Transferencia">📱 Transferencia (Mercado Pago/CBU)</option>
                  <option value="Cuenta Corriente">⚖️ Cuenta Corriente (A cuenta/Fiado)</option>
                </select>
              </div>

              {/* Invoice Type Select */}
              <div className="form-group" style={{ marginBottom: '0.75rem' }}>
                <label className="form-label" style={{ fontSize: '0.8rem' }}>Tipo de Comprobante</label>
                <select
                  className="form-select"
                  style={{ padding: '0.5rem 0.75rem', fontSize: '0.9rem' }}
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
                <div style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', padding: '0.75rem', marginBottom: '0.75rem', backgroundColor: 'var(--bg-secondary)' }}>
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

              {/* Descuento sobre el total del ticket */}
              <div className="form-group" style={{ marginBottom: '0.75rem' }}>
                <label className="form-label" style={{ fontSize: '0.8rem' }}>Descuento sobre el total</label>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <select
                    className="form-select"
                    style={{ padding: '0.5rem 0.6rem', fontSize: '0.85rem', flex: '1 1 auto' }}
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
                      style={{ width: '90px', padding: '0.5rem 0.6rem', fontSize: '0.85rem' }}
                    />
                  )}
                </div>
              </div>

              {/* Tax totals */}
              <div style={{ fontSize: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.25rem', color: 'var(--text-muted)', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Neto Gravado:</span>
                  <span>${totals.subtotal.toFixed(2)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>IVA Acumulado:</span>
                  <span>${totals.iva.toFixed(2)}</span>
                </div>
                {totals.descuentoTotal > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#15803d', fontWeight: 700 }}>
                    <span>Descuento total:</span>
                    <span>-${totals.descuentoTotal.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</span>
                  </div>
                )}
              </div>

              {/* Final total */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '0.25rem 0' }}>
                <strong style={{ fontSize: '1.2rem' }}>Total General:</strong>
                <strong style={{ fontSize: '1.5rem', color: 'var(--primary)' }}>
                  ${totals.total.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                </strong>
              </div>

              {faltaIdentificarComprador && (
                <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'flex-start', padding: '0.6rem 0.75rem', margin: '0.5rem 0', backgroundColor: '#fef3c7', color: '#92400e', borderRadius: 'var(--radius-sm)', fontSize: '0.82rem' }}>
                  <Info size={16} style={{ flex: '0 0 auto', marginTop: '0.1rem' }} />
                  <span>{mensajeIdentificacion(umbralIdentificacion)} Elegí un cliente con documento o cargá sus datos en el tipo de comprobante.</span>
                </div>
              )}

              <button
                onClick={handleCheckout}
                className="btn btn-primary btn-lg pos-checkout-button"
                style={{ width: '100%', padding: '0.85rem' }}
                disabled={submitting || cart.length === 0 || cajaCerrada.cerrado}
              >
                {cajaCerrada.cerrado ? 'Caja cerrada por Cierre Z' : submitting ? 'Emitiendo CAE AFIP...' : 'Emitir Factura y Cobrar'}
              </button>
            </div>
          </div>
        </div>
      )}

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
