'use client';

import { useEffect, useState, use } from 'react';
import { Printer, X } from 'lucide-react';
import QRCode from 'qrcode';

export default function PrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [venta, setVenta] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [paperWidthMm, setPaperWidthMm] = useState(80);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    const fetchVenta = async () => {
      try {
        const res = await fetch(`/api/tenant/ventas/${id}`);
        if (!res.ok) {
          throw new Error('No se pudo obtener el comprobante.');
        }
        const data = await res.json();
        setVenta(data);
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    fetchVenta();
  }, [id]);

  useEffect(() => {
    if (!venta?.qrUrl) return;
    QRCode.toDataURL(venta.qrUrl, { margin: 0, width: 320 })
      .then(setQrDataUrl)
      .catch((err) => console.error('Error generando QR AFIP:', err));
  }, [venta?.qrUrl]);

  useEffect(() => {
    if (!venta || loading || error) return;
    if (venta.qrUrl && !qrDataUrl) return; // Esperar a que el QR esté listo antes de imprimir

    const timeout = window.setTimeout(() => {
      window.print();
    }, 350);

    return () => window.clearTimeout(timeout);
  }, [venta, loading, error, qrDataUrl]);

  if (loading) {
    return <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>Cargando comprobante...</div>;
  }

  if (error || !venta) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', color: '#ef4444' }}>
        <h3>⚠️ Error</h3>
        <p>{error || 'Comprobante no disponible.'}</p>
      </div>
    );
  }

  const { items, cliente, empresa } = venta;
  const config = empresa?.configAfip;
  const isFiscal = venta.estado !== 'DEMO' && venta.cae;
  // Seña de la orden de servicio cobrada con esta venta (no en notas de crédito)
  const sena = venta.tipoComprobante?.startsWith('Nota de Crédito') ? 0 : Math.min(Number(venta.ordenServicio?.senaMonto ?? 0), Number(venta.total));

  // Determine letter box
  let letter = 'X';
  let title = 'COMPROBANTE';
  let subtitle = 'COMPROBANTE CLASE "X"';
  
  if (venta.tipoComprobante === 'Factura A' || venta.tipoComprobante === 'Nota de Crédito A') {
    letter = 'A';
    title = venta.tipoComprobante.startsWith('Nota') ? 'NOTA DE CRÉDITO' : 'FACTURA';
    subtitle = 'COMPROBANTE CLASE "A"';
  } else if (venta.tipoComprobante === 'Factura B' || venta.tipoComprobante === 'Nota de Crédito B') {
    letter = 'B';
    title = venta.tipoComprobante.startsWith('Nota') ? 'NOTA DE CRÉDITO' : 'FACTURA';
    subtitle = 'COMPROBANTE CLASE "B"';
  } else if (venta.tipoComprobante === 'Factura C' || venta.tipoComprobante === 'Nota de Crédito C') {
    letter = 'C';
    title = venta.tipoComprobante.startsWith('Nota') ? 'NOTA DE CRÉDITO' : 'FACTURA';
    subtitle = 'COMPROBANTE CLASE "C"';
  } else if (venta.tipoComprobante === 'Nota de Crédito X') {
    title = 'NOTA DE CRÉDITO';
    subtitle = 'COMPROBANTE CLASE "X"';
  }

  const code = venta.tipoComprobante === 'Factura A' ? '01'
    : venta.tipoComprobante === 'Nota de Crédito A' ? '03'
    : venta.tipoComprobante === 'Factura B' ? '06'
    : venta.tipoComprobante === 'Nota de Crédito B' ? '08'
    : venta.tipoComprobante === 'Factura C' ? '11'
    : venta.tipoComprobante === 'Nota de Crédito C' ? '13'
    : '99';

  const formattedDocNum = `${venta.puntoVenta.toString().padStart(4, '0')}-${venta.numeroComprobante.toString().padStart(8, '0')}`;
  const fechaHora = new Date(venta.createdAt);
  const ticketWidthMm = Math.max(54, paperWidthMm - 4);

  return (
    <div className="print-page-root" style={{ background: '#f5f5f5', minHeight: '100vh', padding: '1.5rem 0' }}>
      
      {/* PRINT TOOLBAR (Hidden in Print) */}
      <div className="no-print" style={{
        maxWidth: '580px',
        margin: '0 auto 1.5rem auto',
        padding: '0.75rem 1.25rem',
        backgroundColor: '#ffffff',
        borderRadius: 'var(--radius-md)',
        boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center'
      }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>Vista de Impresión</span>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            <span>Ancho papel</span>
            <select
              className="form-select"
              value={paperWidthMm}
              onChange={(e) => setPaperWidthMm(Number(e.target.value))}
              style={{ width: '92px', padding: '0.35rem 0.5rem', fontSize: '0.8rem' }}
            >
              <option value={58}>58 mm</option>
              <option value={76}>76 mm</option>
              <option value={80}>80 mm</option>
            </select>
          </label>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button onClick={() => window.print()} className="btn btn-primary btn-sm" style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
            <Printer size={14} />
            <span>Imprimir (Ctrl+P)</span>
          </button>
          <button onClick={() => window.close()} className="btn btn-secondary btn-sm" style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
            <X size={14} />
            <span>Cerrar</span>
          </button>
        </div>
      </div>

      {/* RECEIPT WRAPPER */}
      <div style={{
        maxWidth: '500px',
        margin: '0 auto',
        padding: '2.5rem 2rem',
        backgroundColor: '#ffffff',
        boxShadow: '0 1px 3px rgb(0 0 0 / 0.1)',
        border: '1px solid #e5e7eb',
        fontFamily: 'Courier New, monospace',
        color: '#000000',
        lineHeight: '1.3'
      }} className="print-ticket no-print">
        
        {/* Argentina Standard Invoice Header Box */}
        <div style={{
          border: '2px solid #000000',
          position: 'relative',
          padding: '1rem',
          marginBottom: '1.5rem'
        }}>
          {/* Centered Letter Code */}
          <div className="invoice-letter-box" style={{
            position: 'absolute',
            top: '-1px',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            border: '2px solid #000000',
            backgroundColor: '#ffffff',
            width: '45px',
            height: '45px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
            fontWeight: 'bold',
            fontSize: '1.75rem',
            lineHeight: 1
          }}>
            {letter}
            <span style={{ fontSize: '0.45rem', textTransform: 'uppercase' }}>cod. {code}</span>
          </div>

          <div className="invoice-header-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginTop: '0.5rem' }}>
            {/* Left Col: Emisor Info */}
            <div style={{ fontSize: '0.75rem' }}>
              <div style={{ fontWeight: 'bold', fontSize: '0.95rem', marginBottom: '0.25rem' }}>
                {config?.razonSocial || empresa?.nombre || 'Comercio Demo'}
              </div>
              <div>CUIT: {config?.cuit || empresa?.cuit || '-'}</div>
              <div>Cond. IVA: {config?.condicionIva || empresa?.condicionIva || '-'}</div>
              <div>P. Venta: {venta.puntoVenta.toString().padStart(4, '0')}</div>
            </div>

            {/* Right Col: Invoice Info */}
            <div className="invoice-info" style={{ fontSize: '0.75rem', textAlign: 'right' }}>
              <div style={{ fontWeight: 'bold', fontSize: '0.95rem', marginBottom: '0.25rem' }}>
                {title}
              </div>
              <div style={{ fontWeight: 'bold', marginBottom: '0.25rem' }}>
                {subtitle}
              </div>
              <div>Nº: {formattedDocNum}</div>
              <div>Fecha: {fechaHora.toLocaleDateString('es-AR')}</div>
              <div>Hora: {fechaHora.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })} hs</div>
            </div>
          </div>
        </div>

        {/* CLIENT INFO SECTION */}
        <div style={{
          borderBottom: '1px dashed #000000',
          paddingBottom: '0.75rem',
          marginBottom: '1rem',
          fontSize: '0.8rem'
        }}>
          <div style={{ fontWeight: 'bold', marginBottom: '0.25rem' }}>RECEPTOR:</div>
          <div>Cliente: <strong>{cliente.razonSocial}</strong></div>
          <div>{cliente.tipoDoc}: {cliente.nroDoc}</div>
          <div>Cond. IVA: {cliente.condicionIva}</div>
          {cliente.direccion && <div>Dirección: {cliente.direccion}</div>}
        </div>

        {/* ITEMS LIST */}
        <div style={{ minHeight: '120px', fontSize: '0.8rem' }}>
          {/* Header */}
          <div className="receipt-items-header" style={{
            display: 'flex',
            fontWeight: 'bold',
            borderBottom: '1px solid #000000',
            paddingBottom: '0.25rem',
            marginBottom: '0.5rem'
          }}>
            <div className="receipt-item-desc" style={{ flex: '2' }}>Descripción</div>
            <div style={{ flex: '1', textAlign: 'right' }}>Cant.</div>
            <div style={{ flex: '1', textAlign: 'right' }}>P.Unit</div>
            <div style={{ flex: '1', textAlign: 'right' }}>Total</div>
          </div>

          {/* Table Items */}
          {items.map((item: any) => (
            <div key={item.id} className="receipt-item-row" style={{ display: 'flex', marginBottom: '0.4rem' }}>
              <div className="receipt-item-desc" style={{ flex: '2', wordBreak: 'break-word' }}>
                {item.productoName}
                {item.descuentoPorcentaje > 0 && (
                  <span style={{ fontSize: '0.65rem', fontWeight: 'bold' }}> ({parseFloat(item.descuentoPorcentaje).toFixed(0)}% OFF)</span>
                )}
              </div>
              <div style={{ flex: '1', textAlign: 'right' }}>
                {parseFloat(item.cantidad).toFixed(item.productoName.toLowerCase().includes('peso') || item.productoName.toLowerCase().includes('kg') ? 3 : 2)}
              </div>
              <div style={{ flex: '1', textAlign: 'right' }}>
                ${parseFloat(item.precioUnitario).toFixed(2)}
              </div>
              <div style={{ flex: '1', textAlign: 'right', fontWeight: 'bold' }}>
                ${parseFloat(item.subtotal).toFixed(2)}
              </div>
            </div>
          ))}
        </div>

        {/* BILL TOTALS */}
        <div style={{
          borderTop: '1px dashed #000000',
          paddingTop: '0.75rem',
          marginTop: '1rem',
          fontSize: '0.85rem'
        }}>
          {letter === 'A' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', paddingRight: '0.25rem', marginBottom: '0.5rem', opacity: 0.8, fontSize: '0.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Subtotal (Neto):</span>
                <span>${parseFloat(venta.subtotal).toFixed(2)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>IVA Discriminado:</span>
                <span>${parseFloat(venta.iva).toFixed(2)}</span>
              </div>
            </div>
          )}

          {parseFloat(venta.descuentoTotal) > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '0.25rem' }}>
              <span>Descuento:</span>
              <span>-${parseFloat(venta.descuentoTotal).toFixed(2)}</span>
            </div>
          )}

          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '1.15rem',
            fontWeight: 'bold',
            marginTop: '0.25rem'
          }}>
            <span>TOTAL:</span>
            <span>${parseFloat(venta.total).toLocaleString('es-AR', { minimumFractionDigits: 2 })}</span>
          </div>
          {sena > 0 && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.25rem' }}>
                <span>Seña recibida{venta.ordenServicio?.senaFormaPago ? ` (${venta.ordenServicio.senaFormaPago})` : ''} · Orden N° {venta.ordenServicio?.numero}:</span>
                <span>-${sena.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold' }}>
                <span>SALDO PAGADO:</span>
                <span>${(Number(venta.total) - sena).toLocaleString('es-AR', { minimumFractionDigits: 2 })}</span>
              </div>
            </>
          )}
          <div style={{ fontSize: '0.75rem', marginTop: '0.5rem', fontStyle: 'italic' }}>
            Forma de Pago: {venta.formaPago}
          </div>
        </div>

        {/* FISCAL DATA FOOTER (AFIP) */}
        {isFiscal ? (
          <div style={{
            marginTop: '2rem',
            paddingTop: '0.75rem',
            borderTop: '1px solid #000000',
            fontSize: '0.75rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.2rem'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold' }}>
              <span>🔑 CAE:</span>
              <span>{venta.cae}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>📅 Vencimiento CAE:</span>
              <span>{new Date(venta.caeVencimiento).toLocaleDateString('es-AR')}</span>
            </div>
            <div style={{ textAlign: 'center', marginTop: '0.5rem', fontWeight: 'bold', fontSize: '0.65rem' }}>
              Comprobante autorizado por AFIP
            </div>
            {qrDataUrl && (
              <div style={{ textAlign: 'center', marginTop: '0.5rem' }}>
                <img src={qrDataUrl} alt="QR AFIP" style={{ display: 'inline-block', width: '32mm', height: '32mm' }} />
              </div>
            )}
          </div>
        ) : null}

      </div>

      <div className="thermal-ticket">
        <div style={{ textAlign: 'center', fontWeight: 800, fontSize: '15px', marginBottom: '2mm' }}>
          {config?.razonSocial || empresa?.nombre || 'Comercio'}
        </div>
        <div style={{ textAlign: 'center', fontSize: '12px', marginBottom: '2mm' }}>
          CUIT: {config?.cuit || empresa?.cuit || '-'}
          <br />
          IVA: {config?.condicionIva || empresa?.condicionIva || '-'}
        </div>

        <div style={{ borderTop: '1px dashed #000', borderBottom: '1px dashed #000', padding: '2mm 0', marginBottom: '2mm', textAlign: 'center' }}>
          <div style={{ fontWeight: 800, fontSize: '15px' }}>{title}</div>
          <div>Clase {letter} - Cod. {code}</div>
          <div>Nro: {formattedDocNum}</div>
          <div>{fechaHora.toLocaleDateString('es-AR')} {fechaHora.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</div>
        </div>

        <div style={{ fontSize: '12px', marginBottom: '2mm' }}>
          <strong>Cliente:</strong> {cliente.razonSocial}
          <br />
          {cliente.tipoDoc}: {cliente.nroDoc}
          <br />
          IVA: {cliente.condicionIva}
        </div>

        <div style={{ borderTop: '1px dashed #000', paddingTop: '2mm' }}>
          {items.map((item: any) => (
            <div key={item.id} style={{ marginBottom: '2mm', breakInside: 'avoid' }}>
              <div style={{ fontWeight: 700, overflowWrap: 'break-word' }}>
                {item.productoName}
                {item.descuentoPorcentaje > 0 && ` (${Number(item.descuentoPorcentaje).toFixed(0)}% OFF)`}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '2mm' }}>
                <span>{Number(item.cantidad).toLocaleString('es-AR')} x ${Number(item.precioUnitario).toLocaleString('es-AR', { minimumFractionDigits: 2 })}</span>
                <strong>${Number(item.subtotal).toLocaleString('es-AR', { minimumFractionDigits: 2 })}</strong>
              </div>
            </div>
          ))}
        </div>

        <div style={{ borderTop: '1px dashed #000', paddingTop: '2mm', marginTop: '2mm' }}>
          {letter === 'A' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Neto</span>
                <span>${Number(venta.subtotal).toLocaleString('es-AR', { minimumFractionDigits: 2 })}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>IVA</span>
                <span>${Number(venta.iva).toLocaleString('es-AR', { minimumFractionDigits: 2 })}</span>
              </div>
            </>
          )}
          {Number(venta.descuentoTotal) > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Descuento</span>
              <span>-${Number(venta.descuentoTotal).toLocaleString('es-AR', { minimumFractionDigits: 2 })}</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 900, fontSize: '17px', marginTop: '1mm' }}>
            <span>TOTAL</span>
            <span>${Number(venta.total).toLocaleString('es-AR', { minimumFractionDigits: 2 })}</span>
          </div>
          {sena > 0 && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Seña (Orden N° {venta.ordenServicio?.numero})</span>
                <span>-${sena.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 900 }}>
                <span>SALDO PAGADO</span>
                <span>${(Number(venta.total) - sena).toLocaleString('es-AR', { minimumFractionDigits: 2 })}</span>
              </div>
            </>
          )}
          <div style={{ marginTop: '2mm' }}>Pago: {venta.formaPago}</div>
        </div>

        {isFiscal && (
          <div style={{ borderTop: '1px dashed #000', paddingTop: '2mm', marginTop: '2mm', fontSize: '11px' }}>
            CAE: {venta.cae}
            <br />
            Vto CAE: {new Date(venta.caeVencimiento).toLocaleDateString('es-AR')}
            {qrDataUrl && (
              <div style={{ textAlign: 'center', marginTop: '1mm' }}>
                <img
                  src={qrDataUrl}
                  alt="QR AFIP"
                  style={{ display: 'inline-block', width: '32mm', height: '32mm' }}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Global CSS overrides for printing */}
      <style jsx global>{`
        .thermal-ticket {
          display: block;
          max-width: ${ticketWidthMm}mm;
          width: ${ticketWidthMm}mm;
          margin: 0 auto;
          padding: 2mm;
          background: #ffffff;
          color: #000000;
          font-family: 'Courier New', monospace;
          font-size: 13px;
          line-height: 1.35;
          font-weight: 700;
          box-sizing: border-box;
        }
        @media print {
          @page {
            size: ${paperWidthMm}mm auto;
            margin: 0;
          }
          .no-print {
            display: none !important;
          }
          .sidebar,
          .navbar {
            display: none !important;
          }
          html,
          body {
            background-color: #ffffff !important;
            padding: 0 !important;
            margin: 0 !important;
            width: ${ticketWidthMm}mm !important;
            min-width: ${ticketWidthMm}mm !important;
            min-height: 0 !important;
            height: auto !important;
            overflow: visible !important;
          }
          body > div {
            width: ${ticketWidthMm}mm !important;
            min-height: 0 !important;
            height: auto !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          .main-layout,
          .content-area,
          main,
          .container {
            display: block !important;
            width: 100% !important;
            max-width: none !important;
            min-height: 0 !important;
            padding: 0 !important;
            margin: 0 !important;
            background: #ffffff !important;
          }
          .print-page-root {
            background: #ffffff !important;
            min-height: 0 !important;
            height: auto !important;
            padding: 0 !important;
            margin: 0 !important;
            width: ${ticketWidthMm}mm !important;
          }
          .print-ticket {
            display: none !important;
          }
          .thermal-ticket {
            display: block !important;
            position: static !important;
            max-width: ${ticketWidthMm}mm !important;
            width: ${ticketWidthMm}mm !important;
            box-sizing: border-box !important;
            padding: 1.5mm 1.5mm 0 1.5mm !important;
            margin: 0 !important;
            font-family: 'Courier New', monospace !important;
            color: #000 !important;
            background: #fff !important;
            font-size: 12px !important;
            line-height: 1.3 !important;
            font-weight: 700 !important;
            overflow: visible !important;
            page-break-after: avoid !important;
            break-after: avoid !important;
          }
          .thermal-ticket * {
            max-width: 100% !important;
            box-sizing: border-box !important;
            font-weight: 700 !important;
            color: #000000 !important;
          }
          .thermal-ticket strong,
          .thermal-ticket [style*="900"],
          .thermal-ticket [style*="800"] {
            font-weight: 900 !important;
          }
        }
      `}</style>
    </div>
  );
}
