'use client';

import { useEffect, useState } from 'react';
import { Loader2, Search, Wrench, X } from 'lucide-react';
import { formatMoney } from '@/lib/format';
import { BadgeEstado } from '@/components/servicio/BadgeEstado';

// Desde el Punto de venta: elegir una orden de servicio técnico lista para cobrar
// (aceptada o terminada, sin entregar y con presupuesto). Al elegirla se carga en el carrito.

type OrdenCobrable = {
  id: string; numero: number; estado: string; clienteNombre: string; equipo: string; total: number; senaMonto: number;
};

export default function ElegirOrdenCobro({ onElegir, onCerrar }: { onElegir: (id: string) => void; onCerrar: () => void }) {
  const [q, setQ] = useState('');
  const [datos, setDatos] = useState<{ q: string; ordenes: OrdenCobrable[] } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let vigente = true;
    const t = setTimeout(() => {
      fetch(`/api/tenant/servicio/ordenes?estado=COBRABLES&search=${encodeURIComponent(q.trim())}`)
        .then(async (r) => {
          const d = await r.json();
          if (!r.ok) throw new Error(d.error || 'No se pudieron cargar las órdenes.');
          if (vigente) setDatos({ q, ordenes: d.ordenes ?? [] });
        })
        .catch((e) => vigente && setError((e as Error).message));
    }, q ? 300 : 0);
    return () => { vigente = false; clearTimeout(t); };
  }, [q]);

  const cargando = !datos || datos.q !== q;
  return (
    <div className="modal-overlay" onClick={onCerrar}>
      <div className="modal-content" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}><Wrench size={20} /> Cobrar servicio técnico</h3>
          <button type="button" onClick={onCerrar} className="btn btn-secondary btn-sm" style={{ padding: '0.25rem 0.5rem' }} aria-label="Cerrar"><X size={16} /></button>
        </div>
        <div className="modal-body">
          <div style={{ position: 'relative', marginBottom: '0.75rem' }}>
            <Search size={16} style={{ position: 'absolute', left: 10, top: 12, color: 'var(--text-muted)' }} />
            <input
              className="form-input" style={{ paddingLeft: 32 }} autoFocus aria-label="Buscar orden"
              placeholder="N° de orden, cliente, teléfono o equipo" value={q} onChange={(e) => setQ(e.target.value)}
            />
          </div>
          {error && <p style={{ color: '#b91c1c' }}>{error}</p>}
          {cargando && !datos ? (
            <div style={{ textAlign: 'center', padding: '1.5rem' }}><Loader2 className="spin" /></div>
          ) : datos && datos.ordenes.length === 0 ? (
            <p style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '1.5rem 0.5rem' }}>
              {q.trim() ? 'Ninguna orden para cobrar coincide.' : 'No hay órdenes para cobrar.'}
              <br /><span style={{ fontSize: '0.82rem' }}>Se cobran las órdenes aceptadas o terminadas que tienen presupuesto y todavía no se entregaron.</span>
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: '55vh', overflowY: 'auto', opacity: cargando ? 0.6 : 1 }}>
              {datos?.ordenes.map((o) => (
                <button
                  key={o.id} type="button" onClick={() => onElegir(o.id)}
                  style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', width: '100%', textAlign: 'left',
                    padding: '0.7rem 0.85rem', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', background: 'var(--bg-secondary)', cursor: 'pointer',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong>Orden N° {o.numero}</strong> <BadgeEstado estado={o.estado} />
                    </div>
                    <div style={{ fontSize: '0.86rem' }}>{o.clienteNombre}</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{o.equipo}</div>
                  </div>
                  <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <div style={{ fontWeight: 800, fontSize: '1.05rem' }}>{formatMoney(o.total)}</div>
                    {o.senaMonto > 0 && <div style={{ fontSize: '0.76rem', color: '#15803d' }}>seña {formatMoney(o.senaMonto)}</div>}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
