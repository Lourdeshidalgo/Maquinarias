'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { History, Loader2 } from 'lucide-react';

// Historia del stock de un producto (o variante): ventas, servicio técnico, cargas, correcciones.
// Solo con el módulo "Maquinaria y repuestos" (la API devuelve 403 sin él).

type Movimiento = {
  id: string; fecha: string; tipo: string; tipoTexto: string; cantidad: number; stockResultante: number;
  usuario: string | null; detalle: string | null; origen: { texto: string; href: string } | null;
};
type Datos = {
  producto: { codigo: string; nombre: string; stockActual: number; unidad: string };
  desde: string | null; tipos: Record<string, string>;
  movimientos: Movimiento[]; page: number; totalPages: number; total: number;
};

const fechaHora = (s: string) =>
  new Date(s).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Argentina/Buenos_Aires' });
const fecha = (s: string) => new Date(s).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' });
const cant = (v: number) => v.toLocaleString('es-AR', { maximumFractionDigits: 3 });

export default function PanelMovimientos({ productoId, onCerrar }: { productoId: string; onCerrar: () => void }) {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState('');
  const [tipo, setTipo] = useState('');
  const [page, setPage] = useState(1);
  const [cargando, setCargando] = useState(true);

  // La carga se marca en los cambios de página o filtro (no dentro del efecto).
  useEffect(() => {
    let vigente = true;
    const params = new URLSearchParams({ page: String(page) });
    if (tipo) params.set('tipo', tipo);
    fetch(`/api/tenant/productos/${productoId}/movimientos?${params}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'No se pudieron cargar los movimientos.');
        if (vigente) { setDatos(d); setError(''); }
      })
      .catch((e) => vigente && setError((e as Error).message))
      .finally(() => vigente && setCargando(false));
    return () => { vigente = false; };
  }, [productoId, page, tipo]);

  const irA = (p: number) => { setCargando(true); setPage(p); };

  return (
    <div className="modal-overlay" onClick={onCerrar}>
      <div className="modal-content" style={{ maxWidth: 860 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <History size={18} /> Movimientos {datos ? `· ${datos.producto.codigo} ${datos.producto.nombre}` : ''}
          </h3>
          <button type="button" onClick={onCerrar} className="btn btn-secondary btn-sm" style={{ padding: '0.25rem 0.5rem' }} aria-label="Cerrar">✕</button>
        </div>
        <div className="modal-body" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
          {datos && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
              <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                Stock actual: <strong style={{ color: 'var(--text-main)' }}>{cant(datos.producto.stockActual)}</strong>
                {' · '}
                {datos.desde ? `Los movimientos se registran desde el ${fecha(datos.desde)}.` : 'Los movimientos se registran desde esta versión del sistema.'}
              </span>
              <select className="form-select" style={{ maxWidth: 240 }} aria-label="Filtrar por tipo" value={tipo} onChange={(e) => { setCargando(true); setTipo(e.target.value); setPage(1); }}>
                <option value="">Todos los tipos</option>
                {Object.entries(datos.tipos).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
          )}
          {error && <p style={{ color: '#b91c1c' }}>{error}</p>}
          {cargando && !datos ? (
            <div style={{ textAlign: 'center', padding: '2rem' }}><Loader2 className="spin" /></div>
          ) : datos && datos.movimientos.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '1.5rem' }}>Todavía no hay movimientos{tipo ? ' de este tipo' : ''}.</p>
          ) : datos ? (
            <div className="table-container">
              <table className="table">
                <thead>
                  <tr><th>Fecha</th><th>Quién</th><th>Tipo</th><th style={{ textAlign: 'right' }}>Cantidad</th><th style={{ textAlign: 'right' }}>Quedó</th><th>Origen</th></tr>
                </thead>
                <tbody>
                  {datos.movimientos.map((m) => (
                    <tr key={m.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{fechaHora(m.fecha)}</td>
                      <td>{m.usuario ?? '—'}</td>
                      <td>
                        {m.tipoTexto}
                        {m.detalle && <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{m.detalle}</div>}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 600, color: m.cantidad < 0 ? '#b91c1c' : '#15803d' }}>
                        {m.cantidad > 0 ? '+' : ''}{cant(m.cantidad)}
                      </td>
                      <td style={{ textAlign: 'right' }}>{cant(m.stockResultante)}</td>
                      <td>{m.origen ? <Link href={m.origen.href}>{m.origen.texto}</Link> : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
        {datos && datos.totalPages > 1 && (
          <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
            <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1 || cargando} onClick={() => irA(page - 1)}>Más nuevos</button>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Página {datos.page} de {datos.totalPages}</span>
            <button type="button" className="btn btn-secondary btn-sm" disabled={page >= datos.totalPages || cargando} onClick={() => irA(page + 1)}>Más viejos</button>
          </div>
        )}
      </div>
    </div>
  );
}
