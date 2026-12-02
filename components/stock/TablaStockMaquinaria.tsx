'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, History, MapPin, MoreHorizontal, Pencil } from 'lucide-react';
import { etiquetaUnidad } from '@/lib/unidades';

// Stock del módulo "Maquinaria y repuestos": todo lo que hay y lo que se puede conseguir.
// Jerarquía: nombre arriba (lo que se busca con la vista), código y datos chicos abajo.
// En rojo: sin stock o solo de catálogo. Las variantes se ven bajo su repuesto madre, con una
// sola "Vender primero" (la que está desde antes con stock).

/* eslint-disable @typescript-eslint/no-explicit-any -- mismos productos sueltos que usa la página de Stock */
type Producto = any;
export type FilaStock =
  | { tipo: 'producto'; producto: Producto }
  | {
      tipo: 'grupo';
      grupo: { id: string; nombre: string; categoria: string | null; imagenUrl: string | null };
      stockTotal: number;
      rojo: boolean;
      variantes: Producto[];
    };

type Acciones = {
  onEditar: (p: Producto) => void;
  onAjustar: (p: Producto) => void;
  onEliminar: (p: Producto) => void;
  onMovimientos: (p: Producto) => void;
  onAgregarVariante: (p: Producto) => void;
  onAgrupar: (p: Producto) => void;
  onSacarDelGrupo: (p: Producto) => void;
  onPrecio: (p: Producto) => void;
};

const ROJO = '#b91c1c';
const VERDE = '#15803d';
const MUTED = 'var(--text-muted)';
const n = (v: unknown) => parseFloat(String(v ?? '')) || 0;
const cant = (v: unknown) => n(v).toLocaleString('es-AR', { maximumFractionDigits: 3 });
const plata = (v: unknown) => `$${Math.round(n(v)).toLocaleString('es-AR')}`;
const celda = { padding: '0.6rem 0.6rem', verticalAlign: 'middle' } as const;

/** Menú "⋯" con las acciones del producto (así la fila no queda llena de botones). */
function MenuAcciones({ p, a, enGrupo }: { p: Producto; a: Acciones; enGrupo: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const cerrar = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setAbierto(false);
    document.addEventListener('mousedown', cerrar);
    return () => document.removeEventListener('mousedown', cerrar);
  }, [abierto]);
  const item = (texto: string, fn: () => void, color?: string) => (
    <button
      type="button" role="menuitem"
      onClick={() => { setAbierto(false); fn(); }}
      style={{ display: 'block', width: '100%', textAlign: 'left', padding: '0.45rem 0.75rem', border: 'none', background: 'transparent', cursor: 'pointer', fontSize: '0.85rem', color }}
    >
      {texto}
    </button>
  );
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        type="button" className="btn btn-secondary btn-sm" style={{ padding: '0.3rem 0.45rem' }}
        aria-haspopup="menu" aria-expanded={abierto} aria-label={`Más acciones de ${p.nombre}`} onClick={() => setAbierto((x) => !x)}
      >
        <MoreHorizontal size={15} />
      </button>
      {abierto && (
        <div role="menu" style={{ position: 'absolute', right: 0, top: '110%', zIndex: 30, minWidth: 190, background: 'var(--bg-secondary, #fff)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', boxShadow: '0 8px 20px rgba(0,0,0,0.1)', padding: '0.25rem 0' }}>
          {item(p.soloCatalogo ? 'Pasar a Stock' : 'Cargar / ajustar stock', () => a.onAjustar(p))}
          {item('Editar producto', () => a.onEditar(p))}
          {item('Agregar variante', () => a.onAgregarVariante(p))}
          {enGrupo ? item('Sacar del grupo', () => a.onSacarDelGrupo(p)) : item('Agrupar con otro…', () => a.onAgrupar(p))}
          <div style={{ borderTop: '1px solid var(--border-color)', margin: '0.25rem 0' }} />
          {item('Eliminar', () => a.onEliminar(p), ROJO)}
        </div>
      )}
    </div>
  );
}

function FilaProducto({ p, a, variante }: { p: Producto; a: Acciones; variante?: boolean }) {
  const rojo = !!p.rojo;
  const tipo = p.tipo ?? p.varianteTipo;
  const pct = n(p.precioCosto) > 0 ? Math.round(((n(p.precioVenta) - n(p.precioCosto) - n(p.costoEnvio) - n(p.costoPackaging)) / (n(p.precioCosto) + n(p.costoEnvio) + n(p.costoPackaging))) * 100) : null;
  return (
    <tr style={{ background: variante ? 'var(--bg-primary)' : undefined }}>
      {/* Producto: nombre arriba; código, N° de parte y tipo abajo, chicos */}
      <td style={{ ...celda, paddingLeft: variante ? '2.25rem' : celda.padding, borderLeft: variante ? `3px solid ${p.venderPrimero ? VERDE : 'var(--border-color)'}` : undefined }}>
        <div style={{ fontWeight: 600, fontSize: '0.9rem', color: rojo ? ROJO : 'var(--text-main)', lineHeight: 1.3 }}>{p.nombre}</div>
        <div style={{ fontSize: '0.75rem', color: MUTED, marginTop: 2, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontFamily: 'monospace' }}>{p.codigo}</span>
          {p.codigoFabricante && <span>N° parte {p.codigoFabricante}</span>}
          {variante && tipo && <span>· {tipo}</span>}
          {variante && p.venderPrimero && <span style={{ color: VERDE, fontWeight: 700 }}>● Vender primero</span>}
        </div>
      </td>
      <td style={{ ...celda, fontSize: '0.83rem' }}>
        {p.ubicacion ? (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><MapPin size={13} style={{ color: MUTED }} /> {p.ubicacion}</span>
        ) : <span style={{ color: MUTED }}>—</span>}
      </td>
      <td style={{ ...celda, fontSize: '0.83rem', color: p.proveedor?.nombre ? undefined : MUTED }}>{p.proveedor?.nombre ?? '—'}</td>
      <td style={{ ...celda, textAlign: 'right' }}>
        {p.soloCatalogo ? (
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: ROJO }}>Solo en lista</span>
        ) : (
          <>
            <div style={{ fontWeight: 700, fontSize: '0.95rem', color: rojo ? ROJO : 'var(--text-main)' }}>{cant(p.stockActual)}{p.unidad && p.unidad !== 'unidad' && <span style={{ fontSize: '0.72rem', fontWeight: 500, color: MUTED }}> {etiquetaUnidad(p.unidad).toLowerCase()}</span>}</div>
            {rojo && <div style={{ fontSize: '0.72rem', color: ROJO }}>Sin stock</div>}
          </>
        )}
      </td>
      <td style={{ ...celda, textAlign: 'right' }}>
        <button
          type="button" onClick={() => a.onPrecio(p)} title="Cambiar costo, ganancia y precios (efectivo y lista)"
          aria-label={`Cambiar el precio de ${p.nombre}`}
          style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, textAlign: 'right' }}
        >
          <div style={{ fontWeight: 700, fontSize: '0.95rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {plata(p.precioVenta)} <Pencil size={13} style={{ color: 'var(--primary)' }} />
          </div>
          {n(p.precioLista) > 0 && <div style={{ fontSize: '0.76rem', fontWeight: 600 }} title="Precio de lista: tarjeta, transferencia o cuenta corriente">lista {plata(p.precioLista)}</div>}
          <div style={{ fontSize: '0.72rem', color: MUTED }}>
            {p.listaUsd ? `US$ ${n(p.listaUsd.costoLista).toLocaleString('es-AR')}` : `costo ${plata(p.precioCosto)}`}
            {pct !== null && ` · ${pct >= 0 ? '+' : ''}${pct}%`}
          </div>
        </button>
      </td>
      <td style={{ ...celda, width: 1 }}>
        <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
          <button type="button" onClick={() => a.onMovimientos(p)} className="btn btn-secondary btn-sm" style={{ padding: '0.3rem 0.45rem' }} title="Movimientos de stock" aria-label={`Movimientos de ${p.nombre}`}>
            <History size={15} />
          </button>
          <MenuAcciones p={p} a={a} enGrupo={!!variante} />
        </div>
      </td>
    </tr>
  );
}

export default function TablaStockMaquinaria({ filas, acciones }: { filas: FilaStock[]; acciones: Acciones }) {
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
  const alternar = (id: string) =>
    setAbiertos((s) => {
      const x = new Set(s);
      if (x.has(id)) x.delete(id);
      else x.add(id);
      return x;
    });

  return (
    <div className="table-container" style={{ width: '100%', overflowX: 'auto' }}>
      <table className="table" style={{ width: '100%' }}>
        <thead>
          <tr>
            <th>Producto</th>
            <th style={{ width: '15%' }}>Ubicación</th>
            <th style={{ width: '15%' }}>Proveedor</th>
            <th style={{ width: '9%', textAlign: 'right' }}>Stock</th>
            <th style={{ width: '14%', textAlign: 'right' }}>Precio</th>
            <th style={{ width: 1 }}></th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => {
            if (f.tipo === 'producto') return <FilaProducto key={f.producto.id} p={f.producto} a={acciones} />;
            const abierto = abiertos.has(f.grupo.id);
            const primera = f.variantes.find((v) => v.venderPrimero);
            return (
              <Fragment key={`g-${f.grupo.id}`}>
                {/* Repuesto madre: se despliega para ver sus variantes */}
                <tr style={{ cursor: 'pointer', background: abierto ? 'var(--bg-tertiary)' : undefined }} onClick={() => alternar(f.grupo.id)}>
                  <td style={celda}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <button
                        type="button" className="btn btn-secondary btn-sm" style={{ padding: '0.2rem 0.3rem' }} aria-expanded={abierto}
                        aria-label={`${abierto ? 'Ocultar' : 'Ver'} variantes de ${f.grupo.nombre}`}
                        onClick={(e) => { e.stopPropagation(); alternar(f.grupo.id); }}
                      >
                        {abierto ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      </button>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.92rem', color: f.rojo ? ROJO : 'var(--text-main)' }}>{f.grupo.nombre}</div>
                        <div style={{ fontSize: '0.75rem', color: MUTED }}>
                          {f.variantes.length} variantes
                          {primera ? <> · vender primero: <span style={{ color: VERDE, fontWeight: 600 }}>{primera.codigo}</span></> : ' · ninguna en stock'}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td style={celda}></td>
                  <td style={celda}></td>
                  <td style={{ ...celda, textAlign: 'right' }}>
                    <div style={{ fontWeight: 700, fontSize: '0.95rem', color: f.rojo ? ROJO : 'var(--text-main)' }}>{cant(f.stockTotal)}</div>
                    <div style={{ fontSize: '0.72rem', color: f.rojo ? ROJO : MUTED }}>{f.rojo ? 'Sin stock' : 'en total'}</div>
                  </td>
                  <td style={{ ...celda, textAlign: 'right' }}>
                    {primera && <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{plata(primera.precioVenta)}</div>}
                    <div style={{ fontSize: '0.72rem', color: MUTED }}>{primera ? 'el de vender primero' : '—'}</div>
                  </td>
                  <td style={{ ...celda, fontSize: '0.75rem', color: MUTED, whiteSpace: 'nowrap', textAlign: 'right' }}>{abierto ? 'Ocultar' : 'Ver variantes'}</td>
                </tr>
                {abierto && f.variantes.map((v) => <FilaProducto key={v.id} p={v} a={acciones} variante />)}
              </Fragment>
            );
          })}
          {filas.length === 0 && (
            <tr>
              <td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: MUTED }}>No se encontraron productos.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
