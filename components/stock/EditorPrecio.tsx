'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Loader2, X } from 'lucide-react';
import { costoVigenteDesdeLista } from '@/lib/costos';

// Lapicito del precio en Stock: todo en un solo lugar.
//   Precio de lista del proveedor − bonificación (± IVA) (× dólar) = costo
//   costo + ganancia % = precio de venta
// Cambiar la lista, la bonificación o el costo mueve el precio con la misma ganancia; cambiar el %
// recalcula el precio y cambiar el precio recalcula el %. Si la lista está en dólares, el costo en
// pesos sale del dólar del proveedor (cuando ese dólar cambia, se actualizan todos sus productos).

/* eslint-disable @typescript-eslint/no-explicit-any -- producto del listado de Stock */
type Producto = any;

const n = (v: unknown) => parseFloat(String(v ?? '').replace(',', '.')) || 0;
const redondo = (v: number) => Math.round(v);
const pesos = (v: number) => `$${Math.round(v).toLocaleString('es-AR')}`;
const solo = (v: string, extra = '') => v.replace(new RegExp(`[^\\d.,${extra}]`, 'g'), '');

export default function EditorPrecio({
  p,
  moduloCostos,
  costoBloqueado,
  onCerrar,
  onGuardado,
}: {
  p: Producto;
  moduloCostos: boolean; // la lista y la ganancia propia se guardan solo con el módulo de costos
  costoBloqueado: boolean;
  onCerrar: () => void;
  onGuardado: (mensaje: string) => void;
}) {
  const extras = n(p.costoEnvio) + n(p.costoPackaging); // envío y packaging se suman al costo
  const lista0 = moduloCostos && p.lista ? p.lista : null; // lista del proveedor preferido
  const enDolares = lista0?.moneda === 'USD';
  const [lista, setLista] = useState(lista0 ? String(lista0.costoLista) : '');
  const [bonif, setBonif] = useState<string>(lista0?.bonificaciones ?? '');
  const [conIva, setConIva] = useState<boolean>(!!lista0?.incluyeIva);
  const [costoManual, setCostoManual] = useState(String(redondo(n(p.precioCosto))));

  // Costo en pesos: con lista, lo calcula la misma fórmula que usa el sistema; sin lista, el cargado.
  const costoDe = (l: string, b: string, iva: boolean, manual: string): number | null =>
    lista0
      ? costoVigenteDesdeLista({
          costoLista: n(l), moneda: lista0.moneda, bonificaciones: b, bonificacionesBase: lista0.bonificacionesBase,
          incluyeIva: iva, ivaPorcentaje: n(p.ivaPorcentaje), ivaEnCosto: lista0.ivaEnCosto !== false, cotizacion: p.dolar,
        })
      : n(manual);
  const costo = costoDe(lista, bonif, conIva, costoManual);
  const costoReal = (costo ?? 0) + extras;
  const pctDe = (precio: number, real = costoReal) => (real > 0 ? ((precio - real) / real) * 100 : 0);
  const [precio, setPrecio] = useState(String(redondo(n(p.precioVenta))));
  const [pct, setPct] = useState(() => String(Math.round(pctDe(n(p.precioVenta), n(p.precioCosto) + extras) * 10) / 10));
  // Precio de lista (tarjeta, transferencia, cuenta corriente): sigue al de efectivo con la misma
  // proporción, salvo que lo cambies a mano. Vacío = un solo precio.
  const lista0Venta = n(p.precioLista) > 0 ? n(p.precioLista) : null;
  const [precioLst, setPrecioLst] = useState(lista0Venta ? String(redondo(lista0Venta)) : '');
  const [ratio, setRatio] = useState<number | null>(lista0Venta && n(p.precioVenta) > 0 ? lista0Venta / n(p.precioVenta) : null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const setEfectivo = (v: string) => {
    setPrecio(v);
    if (ratio) setPrecioLst(String(redondo(n(v) * ratio)));
  };
  const cambiarPrecioLista = (v: string) => {
    setPrecioLst(v);
    setRatio(n(v) > 0 && n(precio) > 0 ? n(v) / n(precio) : null);
  };
  const recargoLista = n(precioLst) > 0 && n(precio) > 0 ? Math.round(((n(precioLst) - n(precio)) / n(precio)) * 1000) / 10 : null;

  // Cambió algo del costo: el precio acompaña con la misma ganancia.
  const nuevoCosto = (c: number | null) => {
    if (c !== null) setEfectivo(String(redondo((c + extras) * (1 + n(pct) / 100))));
  };
  const cambiarLista = (v: string) => { setLista(v); nuevoCosto(costoDe(v, bonif, conIva, costoManual)); };
  const cambiarBonif = (v: string) => { setBonif(v); nuevoCosto(costoDe(lista, v, conIva, costoManual)); };
  const cambiarIva = (v: boolean) => { setConIva(v); nuevoCosto(costoDe(lista, bonif, v, costoManual)); };
  const cambiarCosto = (v: string) => { setCostoManual(v); nuevoCosto(n(v)); };
  const cambiarPct = (v: string) => { setPct(v); setEfectivo(String(redondo(costoReal * (1 + n(v) / 100)))); };
  const cambiarPrecio = (v: string) => { setEfectivo(v); setPct(String(Math.round(pctDe(n(v)) * 10) / 10)); };

  const listaCambio = !!lista0 && (n(lista) !== n(lista0.costoLista) || bonif.trim() !== (lista0.bonificaciones ?? '').trim() || conIva !== !!lista0.incluyeIva);

  const patch = async (body: Record<string, unknown>) => {
    const r = await fetch('/api/tenant/productos', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: p.id, ...body }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'No se pudo guardar el precio.');
    return d;
  };

  const guardar = async () => {
    setGuardando(true);
    setError('');
    try {
      // La ganancia se guarda en el producto para que el precio la mantenga cuando cambie el costo
      // (lista nueva, dólar). Si queda por debajo del costo o fuera de rango, se guarda solo el precio.
      const guardarPct = moduloCostos && !costoBloqueado && n(pct) >= 0 && n(pct) <= 1000;
      let d: { precioVenta?: unknown; precioLista?: unknown } = {};
      const listaFinal = n(precioLst) > 0 ? n(precioLst) : null;
      if (lista0 && !costoBloqueado) {
        // 1) Lista del proveedor y ganancia: el sistema recalcula el costo (con historial).
        const body: Record<string, unknown> = {};
        if (listaCambio) body.lista = { costoLista: n(lista), bonificaciones: bonif.trim(), incluyeIva: conIva };
        if (guardarPct) body.margenPorcentaje = String(n(pct));
        if (Object.keys(body).length) d = await patch(body);
        // 2) Los precios quedan los que se ven acá (el sistema redondea distinto).
        const ahora = Object.keys(d).length ? d : p;
        const listaAhora = n(ahora.precioLista) > 0 ? n(ahora.precioLista) : null;
        if (Math.abs(n(ahora.precioVenta) - n(precio)) > 0.5 || (listaAhora === null) !== (listaFinal === null) || Math.abs((listaAhora ?? 0) - (listaFinal ?? 0)) > 0.5) {
          d = await patch({ precioVenta: n(precio), precioLista: listaFinal });
        }
      } else {
        const body: Record<string, unknown> = { precioVenta: n(precio), precioLista: listaFinal };
        if (!costoBloqueado && !lista0) body.precioCosto = n(costoManual);
        if (guardarPct) body.margenPorcentaje = String(n(pct));
        d = await patch(body);
      }
      onGuardado(`Precio de ${p.nombre}: ${pesos(n(d.precioVenta ?? precio))} en efectivo${listaFinal ? ` · ${pesos(listaFinal)} de lista` : ''}.`);
    } catch (e) {
      setError((e as Error).message);
      setGuardando(false);
    }
  };

  const campo = { display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 0', minWidth: 0 } as const;
  const titulo = { fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em', fontWeight: 600 } as const;
  const base = (lista0?.bonificacionesBase ?? '').trim();
  return (
    <div className="modal-overlay" onClick={onCerrar}>
      <div className="modal-content" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3 style={{ marginBottom: 2 }}>Precio</h3>
            <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{p.nombre} · {p.codigo}{p.proveedor?.nombre ? ` · ${p.proveedor.nombre}` : ''}</span>
          </div>
          <button type="button" onClick={onCerrar} className="btn btn-secondary btn-sm" style={{ padding: '0.25rem 0.5rem' }} aria-label="Cerrar"><X size={16} /></button>
        </div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {lista0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingBottom: '0.9rem', borderBottom: '1px solid var(--border-color)' }}>
              <span style={titulo}>Lista del proveedor</span>
              <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <label style={campo}>
                  <span className="form-label" style={{ margin: 0 }}>Precio del proveedor {enDolares ? '(US$)' : '($)'}</span>
                  <input className="form-input" inputMode="decimal" aria-label="Precio del proveedor" value={lista} disabled={costoBloqueado} onChange={(e) => cambiarLista(solo(e.target.value))} />
                </label>
                <label style={campo}>
                  <span className="form-label" style={{ margin: 0 }}>Bonificación %</span>
                  <input className="form-input" aria-label="Bonificación" value={bonif} disabled={costoBloqueado}
                    placeholder={base ? `La del proveedor: ${base}` : 'Ej: 25+10'} onChange={(e) => cambiarBonif(solo(e.target.value, '+%'))} />
                </label>
              </div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.85rem', cursor: costoBloqueado ? 'default' : 'pointer' }}>
                <input type="checkbox" checked={conIva} disabled={costoBloqueado} onChange={(e) => cambiarIva(e.target.checked)} /> La lista ya trae IVA
              </label>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {!bonif.trim() && base ? `Sin bonificación propia: se usa la del proveedor (${base}). ` : ''}
                {enDolares && (p.dolar
                  ? <>Dólar de {p.proveedor?.nombre ?? 'el proveedor'}: <strong>{pesos(p.dolar)}</strong> (<Link href="/dashboard/costos/dolar">cambiarlo</Link>; al cambiarlo se actualizan todos sus productos). </>
                  : <span style={{ color: '#b91c1c' }}>Falta cargar el dólar de este proveedor. </span>)}
                {costo !== null && <>Costo que sale de la lista: <strong>{pesos(costo)}</strong></>}
                {costo !== null && !listaCambio && Math.abs(costo - n(p.precioCosto)) >= 1 && (
                  <span style={{ color: '#b45309' }}> (hoy tiene guardado {pesos(n(p.precioCosto))}: al guardar queda el de la lista)</span>
                )}
              </span>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {lista0 && <span style={titulo}>Venta</span>}
            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-end' }}>
              <label style={campo}>
                <span className="form-label" style={{ margin: 0 }}>Costo</span>
                <input className="form-input" inputMode="decimal" aria-label="Costo"
                  value={lista0 ? (costo !== null ? String(redondo(costo)) : '') : costoManual}
                  disabled={costoBloqueado || !!lista0} title={lista0 ? 'Sale de la lista del proveedor' : undefined}
                  onChange={(e) => cambiarCosto(solo(e.target.value))} />
              </label>
              <label style={campo}>
                <span className="form-label" style={{ margin: 0 }}>Ganancia %</span>
                <input className="form-input" inputMode="decimal" aria-label="Ganancia" value={pct} disabled={costoBloqueado} onChange={(e) => cambiarPct(solo(e.target.value, '-'))} />
              </label>
              <label style={campo}>
                <span className="form-label" style={{ margin: 0 }}>Precio en efectivo</span>
                <input className="form-input" inputMode="decimal" aria-label="Precio en efectivo" value={precio} onChange={(e) => cambiarPrecio(solo(e.target.value))} style={{ fontWeight: 700 }} />
              </label>
            </div>
            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-end' }}>
              <label style={{ ...campo, flex: '0 0 calc(33.3% - 0.5rem)' }}>
                <span className="form-label" style={{ margin: 0 }}>Precio de lista</span>
                <input className="form-input" inputMode="decimal" aria-label="Precio de lista de venta" value={precioLst} placeholder="Igual que efectivo"
                  onChange={(e) => cambiarPrecioLista(solo(e.target.value))} style={{ fontWeight: 700 }} />
              </label>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', paddingBottom: 10, flex: 1 }}>
                {recargoLista !== null
                  ? <>{recargoLista >= 0 ? '+' : ''}{recargoLista}% sobre efectivo. Se cobra con tarjeta, transferencia o cuenta corriente.</>
                  : 'Si lo dejás vacío, se cobra el mismo precio con cualquier forma de pago.'}
              </span>
            </div>
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              {extras > 0 ? `Costo real con envío y packaging: ${pesos(costoReal)}. ` : ''}
              Ganancia por unidad: <strong style={{ color: n(precio) >= costoReal ? '#15803d' : '#b91c1c' }}>{pesos(n(precio) - costoReal)}</strong>

            </p>
          </div>

          {costoBloqueado && <p style={{ margin: 0, fontSize: '0.8rem', color: '#b45309' }}>La lista, el costo y la ganancia los cambia el dueño.</p>}
          {error && <p style={{ margin: 0, color: '#b91c1c', fontSize: '0.85rem' }}>{error}</p>}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onCerrar} disabled={guardando}>Cancelar</button>
          <button type="button" className="btn btn-primary" onClick={guardar} disabled={guardando || (!!lista0 && costo === null) || n(precio) <= 0}>
            {guardando && <Loader2 size={16} className="spin" />} Guardar
          </button>
        </div>
      </div>
    </div>
  );
}
