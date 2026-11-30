'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Loader2, X } from 'lucide-react';

// Lapicito del precio en Stock: costo, ganancia (% sobre el costo) y precio de venta en un solo
// lugar. Cambiar el % recalcula el precio y cambiar el precio recalcula el %.
// Si el costo está en dólares, se carga en US$ y el costo en pesos lo calcula el sistema con el
// dólar del proveedor (cuando ese dólar cambia, se actualizan todos sus productos).

/* eslint-disable @typescript-eslint/no-explicit-any -- producto del listado de Stock */
type Producto = any;

const n = (v: unknown) => parseFloat(String(v ?? '').replace(',', '.')) || 0;
const redondo = (v: number) => Math.round(v);
const pesos = (v: number) => `$${Math.round(v).toLocaleString('es-AR')}`;

export default function EditorPrecio({
  p,
  moduloCostos,
  costoBloqueado,
  onCerrar,
  onGuardado,
}: {
  p: Producto;
  moduloCostos: boolean; // la ganancia propia del producto se guarda solo con el módulo de costos
  costoBloqueado: boolean;
  onCerrar: () => void;
  onGuardado: (mensaje: string) => void;
}) {
  const extras = n(p.costoEnvio) + n(p.costoPackaging); // envío y packaging se suman al costo
  const enDolares = !!p.listaUsd && moduloCostos;
  const [costo, setCosto] = useState(String(redondo(n(p.precioCosto))));
  const [costoUsd, setCostoUsd] = useState(enDolares ? String(p.listaUsd.costoLista) : '');
  const costoReal = () => n(costo) + extras;
  const pctDe = (precio: number) => (costoReal() > 0 ? ((precio - costoReal()) / costoReal()) * 100 : 0);
  const [precio, setPrecio] = useState(String(redondo(n(p.precioVenta))));
  const [pct, setPct] = useState(() => String(Math.round(pctDe(n(p.precioVenta)) * 10) / 10));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const cambiarCosto = (v: string) => {
    setCosto(v);
    // Con el mismo %, el precio acompaña al costo
    const real = n(v) + extras;
    setPrecio(String(redondo(real * (1 + n(pct) / 100))));
  };
  const cambiarPct = (v: string) => {
    setPct(v);
    setPrecio(String(redondo(costoReal() * (1 + n(v) / 100))));
  };
  const cambiarPrecio = (v: string) => {
    setPrecio(v);
    setPct(String(Math.round(pctDe(n(v)) * 10) / 10));
  };

  const guardar = async () => {
    setGuardando(true);
    setError('');
    try {
      const body: Record<string, unknown> = { id: p.id };
      // Se guarda la ganancia del producto para que el precio la mantenga cuando cambie el costo
      // (lista nueva, dólar). Si queda por debajo del costo, solo se guarda el precio.
      const guardarPct = moduloCostos && !costoBloqueado && n(pct) >= 0 && n(pct) <= 1000;
      if (enDolares && !costoBloqueado) {
        // En dólares: el sistema calcula costo y precio con el dólar del proveedor y este %
        body.listaUsd = { costoLista: n(costoUsd), incluyeIva: !!p.listaUsd.incluyeIva, bonificaciones: p.listaUsd.bonificaciones || '' };
        if (guardarPct) body.margenPorcentaje = String(n(pct));
      } else {
        if (!costoBloqueado) body.precioCosto = n(costo);
        if (guardarPct) body.margenPorcentaje = String(n(pct));
        body.precioVenta = n(precio);
      }
      const r = await fetch('/api/tenant/productos', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'No se pudo guardar el precio.');
      onGuardado(`Precio de ${p.nombre}: ${pesos(n(d.precioVenta ?? precio))}.`);
    } catch (e) {
      setError((e as Error).message);
      setGuardando(false);
    }
  };

  const campo = { display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 0' } as const;
  return (
    <div className="modal-overlay" onClick={onCerrar}>
      <div className="modal-content" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3 style={{ marginBottom: 2 }}>Precio</h3>
            <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{p.nombre} · {p.codigo}</span>
          </div>
          <button type="button" onClick={onCerrar} className="btn btn-secondary btn-sm" style={{ padding: '0.25rem 0.5rem' }} aria-label="Cerrar"><X size={16} /></button>
        </div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-end' }}>
            {enDolares ? (
              <label style={campo}>
                <span className="form-label" style={{ margin: 0 }}>Costo en US$</span>
                <input className="form-input" inputMode="decimal" value={costoUsd} disabled={costoBloqueado} onChange={(e) => setCostoUsd(e.target.value.replace(/[^\d.,]/g, ''))} />
              </label>
            ) : (
              <label style={campo}>
                <span className="form-label" style={{ margin: 0 }}>Costo</span>
                <input className="form-input" inputMode="decimal" value={costo} disabled={costoBloqueado} onChange={(e) => cambiarCosto(e.target.value.replace(/[^\d.,]/g, ''))} />
              </label>
            )}
            <label style={campo}>
              <span className="form-label" style={{ margin: 0 }}>Ganancia %</span>
              <input className="form-input" inputMode="decimal" value={pct} disabled={costoBloqueado} onChange={(e) => cambiarPct(e.target.value.replace(/[^\d.,-]/g, ''))} />
            </label>
            <label style={campo}>
              <span className="form-label" style={{ margin: 0 }}>Precio de venta</span>
              <input
                className="form-input" inputMode="decimal" value={enDolares ? '' : precio} disabled={enDolares}
                placeholder={enDolares ? 'Lo calcula el sistema' : ''}
                onChange={(e) => cambiarPrecio(e.target.value.replace(/[^\d.,]/g, ''))}
                style={{ fontWeight: 700 }}
              />
            </label>
          </div>

          {enDolares ? (
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
              Se calcula con el dólar de {p.proveedor?.nombre ?? 'el proveedor'}
              {p.dolar ? <> (<strong>{pesos(p.dolar)}</strong>)</> : ' (todavía no tiene dólar cargado)'} y esta ganancia. Hoy: costo {pesos(n(p.precioCosto))} → precio {pesos(n(p.precioVenta))}.
              {' '}Cuando cambia el dólar de ese proveedor, se actualizan todos sus productos.{' '}
              <Link href="/dashboard/costos/dolar">Cambiar el dólar</Link>
            </p>
          ) : (
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              {extras > 0 ? `Costo real con envío y packaging: ${pesos(costoReal())}. ` : ''}
              Ganancia por unidad: <strong style={{ color: n(precio) >= costoReal() ? '#15803d' : '#b91c1c' }}>{pesos(n(precio) - costoReal())}</strong>
            </p>
          )}
          {costoBloqueado && <p style={{ margin: 0, fontSize: '0.8rem', color: '#b45309' }}>El costo y la ganancia los cambia el dueño.</p>}
          {error && <p style={{ margin: 0, color: '#b91c1c', fontSize: '0.85rem' }}>{error}</p>}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onCerrar} disabled={guardando}>Cancelar</button>
          <button type="button" className="btn btn-primary" onClick={guardar} disabled={guardando}>
            {guardando && <Loader2 size={16} className="spin" />} Guardar
          </button>
        </div>
      </div>
    </div>
  );
}
