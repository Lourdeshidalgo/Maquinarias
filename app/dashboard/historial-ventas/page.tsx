'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, FileText, History, Loader2, Search, Wrench, X } from 'lucide-react';
import { formatMoney } from '@/lib/format';
import { haceCuanto } from '@/lib/clientes/historial';
import { FORMA_SIN_CARGO, type Movimiento } from '@/lib/clientes/movimientos';

// Historial de ventas: cada cosa vendida, a quién, cuándo y cómo pagó (y si fue por servicio técnico).
// Para la garantía: buscás "bujia" y ves todas las veces que se vendió.

type Respuesta = { movimientos: Movimiento[]; total: number; page: number; porPagina: number; conServicio: boolean };
type Filtros = { q: string; formaPago: string; desde: string; hasta: string; servicio: boolean; cliente: { id: string; nombre: string } | null };

const FORMAS = ['Efectivo', 'Tarjeta', 'Transferencia', 'Cuenta Corriente'];
const VACIOS: Filtros = { q: '', formaPago: '', desde: '', hasta: '', servicio: false, cliente: null };
const fecha = (s: string) => new Date(s).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' });
const hoy = () => new Date();

const consulta = (f: Filtros, page: number) => {
  const p = new URLSearchParams();
  if (f.q.trim()) p.set('q', f.q.trim());
  if (f.formaPago) p.set('formaPago', f.formaPago);
  if (f.desde) p.set('desde', f.desde);
  if (f.hasta) p.set('hasta', f.hasta);
  if (f.servicio) p.set('servicio', '1');
  if (f.cliente) p.set('clienteId', f.cliente.id);
  p.set('page', String(page));
  return p.toString();
};

async function traer(f: Filtros, page: number): Promise<Respuesta> {
  const r = await fetch(`/api/tenant/historial-ventas?${consulta(f, page)}`);
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'No se pudo cargar el historial.');
  return d;
}

const COLOR_PAGO: Record<string, string> = {
  Efectivo: 'badge-success', Tarjeta: 'badge-info', Transferencia: 'badge-info', 'Cuenta Corriente': 'badge-warning', [FORMA_SIN_CARGO]: 'badge-danger',
};

export default function HistorialVentasPage() {
  const [filtros, setFiltros] = useState<Filtros>(VACIOS);
  const [buscado, setBuscado] = useState<Filtros>(VACIOS); // los filtros con el texto ya "asentado" (300 ms)
  const [datos, setDatos] = useState<(Respuesta & { clave: string }) | null>(null);
  const [error, setError] = useState('');
  const [cargandoMas, setCargandoMas] = useState(false);
  const [ahora] = useState(hoy);

  useEffect(() => {
    const t = setTimeout(() => setBuscado(filtros), filtros.q === buscado.q ? 0 : 300);
    return () => clearTimeout(t);
  }, [filtros, buscado.q]);

  const clave = consulta(buscado, 1);
  useEffect(() => {
    let vigente = true;
    traer(buscado, 1)
      .then((d) => { if (vigente) { setDatos({ ...d, clave }); setError(''); } })
      .catch((e) => vigente && setError((e as Error).message));
    return () => { vigente = false; };
  }, [buscado, clave]);

  const cargando = !datos || datos.clave !== clave;
  const set = <K extends keyof Filtros>(k: K, v: Filtros[K]) => setFiltros((f) => ({ ...f, [k]: v }));
  const hayFiltros = JSON.stringify(filtros) !== JSON.stringify(VACIOS);

  const verMas = async () => {
    if (!datos) return;
    setCargandoMas(true);
    try {
      const d = await traer(buscado, datos.page + 1);
      setDatos((a) => (a && a.clave === clave ? { ...d, clave, movimientos: [...a.movimientos, ...d.movimientos] } : a));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCargandoMas(false);
    }
  };

  return (
    <div>
      <div style={{ marginBottom: '1rem' }}>
        <Link href="/dashboard/clientes" style={{ color: 'var(--text-muted)', fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <ArrowLeft size={14} /> Clientes
        </Link>
        <h2 style={{ fontSize: '1.6rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}><History size={24} style={{ color: 'var(--primary)' }} /> ¿A quién le vendimos…?</h2>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
          Qué se vendió, a quién, cuándo y cómo pagó{datos?.conServicio ? ', y si fue por servicio técnico' : ''}. Buscá un producto para ver todas las veces que salió (por ejemplo, para una garantía).
        </p>
      </div>

      <div className="card" style={{ marginBottom: '1rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div className="form-group" style={{ margin: 0, flex: '1 1 280px', position: 'relative' }}>
          <label className="form-label">Buscar</label>
          <Search size={16} style={{ position: 'absolute', left: 10, bottom: 11, color: 'var(--text-muted)' }} />
          <input
            className="form-input" style={{ paddingLeft: 32 }} autoFocus aria-label="Buscar en el historial de ventas"
            placeholder="Producto, código, cliente, DNI/CUIT o N° de comprobante (ej: bujia)"
            value={filtros.q} onChange={(e) => set('q', e.target.value)}
          />
        </div>
        <div className="form-group" style={{ margin: 0, width: 180 }}>
          <label className="form-label">Cómo pagó</label>
          <select className="form-select" aria-label="Forma de pago" value={filtros.formaPago} onChange={(e) => set('formaPago', e.target.value)}>
            <option value="">Todas</option>
            {FORMAS.map((f) => <option key={f} value={f}>{f}</option>)}
            {datos?.conServicio && <option value={FORMA_SIN_CARGO}>Sin cargo (servicio)</option>}
          </select>
        </div>
        <div className="form-group" style={{ margin: 0, width: 150 }}>
          <label className="form-label">Desde</label>
          <input type="date" className="form-input" aria-label="Desde" value={filtros.desde} onChange={(e) => set('desde', e.target.value)} />
        </div>
        <div className="form-group" style={{ margin: 0, width: 150 }}>
          <label className="form-label">Hasta</label>
          <input type="date" className="form-input" aria-label="Hasta" value={filtros.hasta} onChange={(e) => set('hasta', e.target.value)} />
        </div>
        {datos?.conServicio && (
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.88rem', paddingBottom: 10, cursor: 'pointer' }}>
            <input type="checkbox" checked={filtros.servicio} onChange={(e) => set('servicio', e.target.checked)} /> Solo servicio técnico
          </label>
        )}
        {hayFiltros && <button type="button" className="btn btn-secondary btn-sm" style={{ marginBottom: 6 }} onClick={() => setFiltros(VACIOS)}>Limpiar</button>}
        {filtros.cliente && (
          <span className="badge badge-info" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', flexBasis: '100%', width: 'fit-content' }}>
            Cliente: {filtros.cliente.nombre}
            <button type="button" aria-label="Quitar el filtro de cliente" onClick={() => set('cliente', null)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, display: 'inline-flex' }}><X size={13} /></button>
          </span>
        )}
      </div>

      {error && <div className="card" style={{ color: '#b91c1c', marginBottom: '1rem' }}>{error}</div>}

      <div className="card" style={{ padding: 0 }}>
        <div style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', color: 'var(--text-muted)', borderBottom: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', gap: 8 }}>
          {cargando ? <><Loader2 size={14} className="spin" /> Buscando…</> : `${datos!.total} ${datos!.total === 1 ? 'renglón' : 'renglones'}${buscado.q.trim() ? ` con "${buscado.q.trim()}"` : ''}`}
        </div>
        {!cargando && datos!.movimientos.length === 0 ? (
          <p style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>No hay ventas con esos filtros.</p>
        ) : datos && (
          <div className="table-container" style={{ margin: 0, opacity: cargando ? 0.5 : 1 }}>
            <table className="table" style={{ fontSize: '0.86rem' }}>
              <thead>
                <tr>
                  <th>Fecha</th><th>Producto</th><th style={{ textAlign: 'right' }}>Cant.</th><th style={{ textAlign: 'right' }}>Importe</th>
                  <th>Cliente</th><th>Cómo pagó</th><th>Comprobante</th>
                </tr>
              </thead>
              <tbody>
                {datos.movimientos.map((m) => (
                  <tr key={`${m.origen}-${m.id}`}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <div style={{ fontWeight: 600 }}>{fecha(m.fecha)}</div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{haceCuanto(m.fecha, ahora)}</div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{m.producto}</div>
                      {m.codigo && <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{m.codigo}</div>}
                    </td>
                    <td style={{ textAlign: 'right', color: m.origen === 'devolucion' ? '#b45309' : undefined }}>{m.origen === 'devolucion' ? '−' : ''}{m.cantidad}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: m.origen === 'devolucion' ? '#b45309' : undefined }}>
                      {m.origen === 'devolucion' ? '−' : ''}{formatMoney(m.subtotal)}
                    </td>
                    <td>
                      {m.cliente?.id ? (
                        <Link href={`/dashboard/clientes/${m.cliente.id}`} style={{ display: 'block' }}>{m.cliente.nombre}</Link>
                      ) : m.cliente?.nombre}
                      {m.cliente?.id && (
                        <button type="button" title="Ver solo lo de este cliente" aria-label={`${m.cliente.nombre}: ver solo lo de este cliente`} onClick={() => set('cliente', m.cliente)}
                          style={{ border: 'none', background: 'transparent', padding: 0, cursor: 'pointer', color: 'var(--text-muted)', fontSize: '0.74rem', textDecoration: 'underline' }}>
                          ver solo este cliente
                        </button>
                      )}
                    </td>
                    <td><span className={`badge ${COLOR_PAGO[m.formaPago] ?? 'badge-info'}`} style={{ fontSize: '0.7rem' }}>{m.formaPago}</span></td>
                    <td style={{ fontSize: '0.8rem' }}>
                      {m.origen === 'devolucion' && <div style={{ color: '#b45309', fontWeight: 600 }}>Devolución</div>}
                      {m.comprobante && m.ventaId && (
                        <a href={`/dashboard/ventas/${m.ventaId}/print`} target="_blank" rel="noreferrer" title="Ver el comprobante"
                          style={{ whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          <FileText size={12} /> {m.comprobante}
                        </a>
                      )}
                      {m.ordenServicio && (
                        <Link href={`/dashboard/servicio/${m.ordenServicio.id}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          <Wrench size={12} /> {m.origen === 'servicio' ? 'Entregado sin cobrar · ' : 'Servicio técnico · '}Orden N° {m.ordenServicio.numero}
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {datos && !cargando && datos.movimientos.length < datos.total && (
          <div style={{ padding: '0.75rem', textAlign: 'center' }}>
            <button type="button" className="btn btn-secondary" disabled={cargandoMas} onClick={verMas}>
              {cargandoMas ? <Loader2 size={16} className="spin" /> : null} Ver más ({datos.total - datos.movimientos.length} restantes)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
