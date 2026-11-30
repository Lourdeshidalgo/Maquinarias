'use client';

import { Fragment, useState } from 'react';
import { ArrowUpDown, ChevronDown, ChevronRight, Layers, Pencil, Settings, Split, Trash2, Link2, PackagePlus } from 'lucide-react';

// Stock del módulo "Maquinaria y repuestos": todo lo que hay y lo que se puede conseguir.
// En rojo: sin stock o solo de catálogo. Las variantes de un repuesto se ven bajo su madre.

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
};

const ROJO = '#b91c1c';
const FONDO_ROJO = '#fef2f2';
const cant = (v: unknown) => (parseFloat(String(v)) || 0).toLocaleString('es-AR', { maximumFractionDigits: 3 });
const plata = (v: unknown) => `$${(parseFloat(String(v)) || 0).toLocaleString('es-AR')}`;
const celda = { padding: '0.5rem 0.4rem', fontSize: '0.83rem' } as const;
const boton = { padding: '0.3rem 0.45rem', height: 'auto' } as const;

function Estado({ p }: { p: Producto }) {
  if (p.soloCatalogo) {
    return <span className="badge badge-danger" style={{ fontSize: '0.68rem' }} title="Lo vende el proveedor; no está en el local">Solo en lista</span>;
  }
  if (parseFloat(p.stockActual) <= 0) return <span className="badge badge-danger" style={{ fontSize: '0.68rem' }}>Sin stock</span>;
  return null;
}

function AccionesProducto({ p, a, enGrupo }: { p: Producto; a: Acciones; enGrupo: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.25rem', flexWrap: 'wrap' }}>
      <button type="button" onClick={() => a.onMovimientos(p)} className="btn btn-secondary btn-sm" style={boton} title="Movimientos de stock" aria-label={`Movimientos de ${p.nombre}`}>
        <Settings size={14} />
      </button>
      <button
        type="button" onClick={() => a.onAjustar(p)} className="btn btn-secondary btn-sm" style={boton}
        title={p.soloCatalogo ? 'Pasar a Stock (cargar cantidad)' : 'Ajustar stock y precios'} aria-label={`Ajustar stock de ${p.nombre}`}
      >
        {p.soloCatalogo ? <PackagePlus size={14} /> : <ArrowUpDown size={14} />}
      </button>
      <button type="button" onClick={() => a.onEditar(p)} className="btn btn-secondary btn-sm" style={boton} title="Editar" aria-label={`Editar ${p.nombre}`}>
        <Pencil size={14} />
      </button>
      <button
        type="button" onClick={() => a.onAgregarVariante(p)} className="btn btn-secondary btn-sm" style={boton}
        title="Agregar variante (otra versión de este repuesto)" aria-label={`Agregar variante de ${p.nombre}`}
      >
        <Layers size={14} />
      </button>
      {enGrupo ? (
        <button type="button" onClick={() => a.onSacarDelGrupo(p)} className="btn btn-secondary btn-sm" style={boton} title="Sacar del grupo" aria-label={`Sacar ${p.nombre} del grupo`}>
          <Split size={14} />
        </button>
      ) : (
        <button type="button" onClick={() => a.onAgrupar(p)} className="btn btn-secondary btn-sm" style={boton} title="Agrupar con otro producto" aria-label={`Agrupar ${p.nombre} con otro producto`}>
          <Link2 size={14} />
        </button>
      )}
      <button type="button" onClick={() => a.onEliminar(p)} className="btn btn-secondary btn-sm" style={{ ...boton, color: ROJO }} title="Eliminar" aria-label={`Eliminar ${p.nombre}`}>
        <Trash2 size={14} />
      </button>
    </div>
  );
}

function FilaProducto({ p, a, variante }: { p: Producto; a: Acciones; variante?: boolean }) {
  const rojo = !!p.rojo;
  return (
    <tr style={{ backgroundColor: rojo ? FONDO_ROJO : variante ? 'var(--bg-primary)' : undefined }}>
      <td style={{ ...celda, paddingLeft: variante ? '2rem' : celda.padding }}>
        <code style={{ fontSize: '0.75rem' }}>{p.codigo}</code>
      </td>
      <td style={{ ...celda, fontWeight: 600, color: rojo ? ROJO : undefined }}>
        {variante && <span className="badge badge-info" style={{ fontSize: '0.66rem', marginRight: 6 }}>{p.tipo ?? p.varianteTipo ?? 'Sin tipo'}</span>}
        {p.nombre}
        {variante && p.venderPrimero && <span className="badge badge-success" style={{ fontSize: '0.66rem', marginLeft: 6 }}>Vender primero</span>}
        {p.codigoFabricante && <div style={{ fontSize: '0.72rem', fontWeight: 400, color: 'var(--text-muted)' }}>N° de parte {p.codigoFabricante}</div>}
      </td>
      <td style={celda}>{p.ubicacion || <span style={{ color: 'var(--text-muted)' }}>—</span>}</td>
      <td style={celda}>{p.proveedor?.nombre || <span style={{ color: 'var(--text-muted)' }}>—</span>}</td>
      <td style={{ ...celda, fontWeight: 600, color: rojo ? ROJO : undefined }}>
        {p.soloCatalogo ? '—' : cant(p.stockActual)} <Estado p={p} />
      </td>
      <td style={{ ...celda, fontWeight: 600 }}>
        {plata(p.precioVenta)}
        {p.precioCredito !== undefined && <div style={{ fontSize: '0.72rem', fontWeight: 400, color: 'var(--text-muted)' }}>Crédito {plata(p.precioCredito)}</div>}
      </td>
      <td style={celda}>
        <AccionesProducto p={p} a={a} enGrupo={!!variante} />
      </td>
    </tr>
  );
}

export default function TablaStockMaquinaria({ filas, acciones }: { filas: FilaStock[]; acciones: Acciones }) {
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
  const alternar = (id: string) =>
    setAbiertos((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="table-container" style={{ width: '100%', overflowX: 'auto' }}>
      <table className="table" style={{ width: '100%' }}>
        <thead>
          <tr>
            <th style={{ width: '13%' }}>Código</th>
            <th>Nombre</th>
            <th style={{ width: '11%' }}>Ubicación</th>
            <th style={{ width: '13%' }}>Proveedor</th>
            <th style={{ width: '10%' }}>Stock</th>
            <th style={{ width: '11%' }}>Precio</th>
            <th style={{ width: '1%', textAlign: 'right' }}>Acciones</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => {
            if (f.tipo === 'producto') return <FilaProducto key={f.producto.id} p={f.producto} a={acciones} />;
            const abierto = abiertos.has(f.grupo.id);
            const desde = Math.min(...f.variantes.map((v) => parseFloat(v.precioVenta) || 0));
            return (
              <Fragment key={`g-${f.grupo.id}`}>
                <tr style={{ backgroundColor: f.rojo ? FONDO_ROJO : undefined, cursor: 'pointer' }} onClick={() => alternar(f.grupo.id)}>
                  <td style={celda}>
                    <button
                      type="button" className="btn btn-secondary btn-sm" style={boton} aria-expanded={abierto}
                      aria-label={`${abierto ? 'Ocultar' : 'Ver'} variantes de ${f.grupo.nombre}`}
                    >
                      {abierto ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </button>
                  </td>
                  <td style={{ ...celda, fontWeight: 700, color: f.rojo ? ROJO : undefined }}>
                    {f.grupo.nombre}
                    <span className="badge badge-secondary" style={{ fontSize: '0.66rem', marginLeft: 6, backgroundColor: 'var(--bg-tertiary)' }}>
                      {f.variantes.length} variantes
                    </span>
                  </td>
                  <td style={celda}>—</td>
                  <td style={celda}>—</td>
                  <td style={{ ...celda, fontWeight: 700, color: f.rojo ? ROJO : undefined }}>
                    {cant(f.stockTotal)} {f.rojo && <span className="badge badge-danger" style={{ fontSize: '0.68rem' }}>Sin stock</span>}
                  </td>
                  <td style={{ ...celda, fontWeight: 600 }}>desde {plata(desde)}</td>
                  <td style={{ ...celda, textAlign: 'right', fontSize: '0.75rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                    {abierto ? 'Ocultar' : 'Ver variantes'}
                  </td>
                </tr>
                {abierto && f.variantes.map((v) => <FilaProducto key={v.id} p={v} a={acciones} variante />)}
              </Fragment>
            );
          })}
          {filas.length === 0 && (
            <tr>
              <td colSpan={7} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>No se encontraron productos.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
