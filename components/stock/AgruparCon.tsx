'use client';

import { useEffect, useState } from 'react';
import { Link2, Loader2, Search } from 'lucide-react';

// "Agrupar con…": une un producto con otro que ya existe (por ejemplo, el mismo repuesto que vino
// de dos listas distintas) para que queden como variantes del mismo repuesto madre.

type Opcion = { id: string; codigo: string; nombre: string; grupoId: string | null; proveedor?: { nombre: string } | null };

export default function AgruparCon({
  producto,
  onCerrar,
  onListo,
}: {
  producto: { id: string; nombre: string };
  onCerrar: () => void;
  onListo: () => void;
}) {
  const [q, setQ] = useState(producto.nombre.split(/\s+/).slice(0, 2).join(' '));
  const [opciones, setOpciones] = useState<Opcion[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = setTimeout(async () => {
      if (!q.trim()) return setOpciones([]);
      setBuscando(true);
      try {
        const params = new URLSearchParams({ page: '1', pageSize: '15', vista: 'maquinaria', search: q.trim() });
        const r = await fetch(`/api/tenant/productos?${params}`);
        const d = await r.json();
        setOpciones(((d.items ?? []) as Opcion[]).filter((o) => o.id !== producto.id));
      } catch {
        setOpciones([]);
      } finally {
        setBuscando(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q, producto.id]);

  const elegir = async (o: Opcion) => {
    setGuardando(true);
    setError('');
    try {
      const r = await fetch('/api/tenant/productos/grupos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productoId: producto.id, conProductoId: o.id }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'No se pudo agrupar.');
      onListo();
    } catch (e) {
      setError((e as Error).message);
      setGuardando(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: 620 }}>
        <div className="modal-header">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Link2 size={18} /> Agrupar «{producto.nombre}» con…</h3>
          <button type="button" onClick={onCerrar} className="btn btn-secondary btn-sm" style={{ padding: '0.25rem 0.5rem' }} aria-label="Cerrar">✕</button>
        </div>
        <div className="modal-body" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: 0 }}>
            Elegí el otro producto. Quedan como variantes del mismo repuesto: cada uno con su stock, su precio y su proveedor.
          </p>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: '0.75rem' }}>
            <Search size={16} style={{ color: 'var(--text-muted)' }} />
            <input className="form-input" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, código, N° de parte…" aria-label="Buscar producto" />
          </div>
          {error && <p style={{ color: '#b91c1c' }}>{error}</p>}
          {buscando ? (
            <div style={{ textAlign: 'center', padding: '1rem' }}><Loader2 className="spin" /></div>
          ) : opciones.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', textAlign: 'center' }}>Sin resultados.</p>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {opciones.map((o) => (
                <li key={o.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '0.45rem 0', borderBottom: '1px solid var(--border-color)' }}>
                  <span style={{ fontSize: '0.88rem' }}>
                    <code style={{ fontSize: '0.75rem' }}>{o.codigo}</code> {o.nombre}
                    {o.proveedor?.nombre && <span style={{ color: 'var(--text-muted)' }}> · {o.proveedor.nombre}</span>}
                    {o.grupoId && <span className="badge badge-info" style={{ fontSize: '0.65rem', marginLeft: 6 }}>ya tiene variantes</span>}
                  </span>
                  <button type="button" className="btn btn-primary btn-sm" disabled={guardando} onClick={() => elegir(o)}>Agrupar</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
