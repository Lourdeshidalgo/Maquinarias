'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FileText, ImageOff, Loader2, Plus, Puzzle, Search } from 'lucide-react';
import { useToast } from '@/components/Toast';
import { esPdf } from '@/lib/despieces/dibujo';

// Despieces (módulo "Maquinaria y repuestos"): para cada modelo de máquina, la lista de piezas
// que lleva, para encontrar rápido el repuesto que piden.

type Despiece = {
  id: string; marca: string; modelo: string; imagenUrl: string | null; piezas: number;
  producto: { id: string; codigo: string; nombre: string } | null;
};

export default function DespiecesPage() {
  const router = useRouter();
  const { showToast, toastNode } = useToast(5000);
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<Despiece[] | null>(null);
  const [nuevo, setNuevo] = useState<{ marca: string; modelo: string } | null>(null);
  const [creando, setCreando] = useState(false);

  useEffect(() => {
    let vigente = true;
    const t = setTimeout(() => {
      fetch(`/api/tenant/despieces?search=${encodeURIComponent(search.trim())}`)
        .then(async (r) => {
          const d = await r.json();
          if (!r.ok) throw new Error(d.error || 'No se pudieron cargar los despieces.');
          if (vigente) setItems(d.items);
        })
        .catch((e) => vigente && showToast((e as Error).message, 'error'));
    }, search ? 300 : 0);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [search, showToast]);

  const crear = async () => {
    if (!nuevo) return;
    setCreando(true);
    try {
      const r = await fetch('/api/tenant/despieces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nuevo),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'No se pudo crear.');
      router.push(`/dashboard/despieces/${d.id}`);
    } catch (e) {
      showToast((e as Error).message, 'error');
      setCreando(false);
    }
  };

  return (
    <div>
      {toastNode}
      <div style={{ marginBottom: '1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ fontSize: '1.75rem', marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Puzzle size={26} style={{ color: 'var(--primary)' }} /> Despieces
          </h2>
          <p style={{ color: 'var(--text-muted)' }}>
            Las piezas de cada modelo de máquina (la tengas o no), para encontrar rápido el repuesto. Buscar «ms 250» en Stock o en el Punto de venta también encuentra sus piezas.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setNuevo({ marca: '', modelo: '' })}>
          <Plus size={16} /> Nuevo despiece
        </button>
      </div>

      <div className="card" style={{ marginBottom: '1rem', position: 'relative' }}>
        <Search size={16} style={{ position: 'absolute', left: 26, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
        <input
          className="form-input" style={{ paddingLeft: 32 }} placeholder="Buscar por marca o modelo (ej: Stihl MS 250)"
          value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Buscar despiece"
        />
      </div>

      {!items ? (
        <p style={{ color: 'var(--text-muted)' }}><Loader2 size={16} className="spin" /> Cargando…</p>
      ) : items.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>
          {search.trim() ? 'No hay despieces con esa búsqueda.' : 'Todavía no cargaste despieces. Empezá con «Nuevo despiece».'}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: '0.75rem' }}>
          {items.map((d) => (
            <Link key={d.id} href={`/dashboard/despieces/${d.id}`} className="card" style={{ margin: 0, padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.35rem', color: 'inherit', textDecoration: 'none' }}>
              <div style={{ height: 110, borderRadius: 'var(--radius-md)', background: 'var(--bg-tertiary)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                {d.imagenUrl && esPdf(d.imagenUrl)
                  ? <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, color: '#b91c1c', fontSize: '0.75rem', fontWeight: 600 }}><FileText size={30} /> PDF</span>
                  : d.imagenUrl
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={d.imagenUrl} alt="" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
                  : <ImageOff size={26} style={{ color: 'var(--text-muted)' }} />}
              </div>
              <strong>{d.marca} {d.modelo}</strong>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {d.piezas} {d.piezas === 1 ? 'pieza' : 'piezas'}{d.producto ? ` · se vende: ${d.producto.codigo}` : ''}
              </span>
            </Link>
          ))}
        </div>
      )}

      {nuevo && (
        <div className="modal-overlay" onClick={() => !creando && setNuevo(null)}>
          <div className="modal-content" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header"><h3>Nuevo despiece</h3></div>
            <div className="modal-body">
              <div className="form-group">
                <label className="form-label" htmlFor="despiece-marca">Marca</label>
                <input id="despiece-marca" className="form-input" autoFocus placeholder="Stihl" value={nuevo.marca} onChange={(e) => setNuevo({ ...nuevo, marca: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="despiece-modelo">Modelo</label>
                <input
                  id="despiece-modelo" className="form-input" placeholder="MS 250" value={nuevo.modelo}
                  onChange={(e) => setNuevo({ ...nuevo, modelo: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && crear()}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setNuevo(null)} disabled={creando}>Cancelar</button>
              <button type="button" className="btn btn-primary" onClick={crear} disabled={creando || !nuevo.marca.trim() || !nuevo.modelo.trim()}>
                {creando && <Loader2 size={16} className="spin" />} Crear y cargar piezas
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
