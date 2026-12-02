'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight, FileText, Loader2, Receipt, RotateCcw, Search, Wallet, Wrench } from 'lucide-react';
import { formatMoney } from '@/lib/format';
import { haceCuanto, textoEntrada, type EntradaHistorial } from '@/lib/clientes/historial';
import { coincide } from '@/lib/clientes/movimientos';
import { BadgeEstado } from '@/components/servicio/BadgeEstado';

// Todo lo que pasó con un cliente: qué compró (cuándo, cómo pagó, el detalle y el comprobante),
// sus devoluciones, su servicio técnico y sus pagos a cuenta. Para la garantía: "¿cuándo se lo llevó?".

type Filtro = 'todo' | 'compras' | 'servicio' | 'pagos';
const fecha = (s: string) => new Date(s).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' });
const hoy = () => new Date();
const COLOR_PAGO: Record<string, string> = { Efectivo: 'badge-success', Tarjeta: 'badge-info', Transferencia: 'badge-info', 'Cuenta Corriente': 'badge-warning' };

const delFiltro = (e: EntradaHistorial, f: Filtro) =>
  f === 'todo' || (f === 'compras' && (e.tipo === 'compra' || e.tipo === 'devolucion')) || (f === 'servicio' && (e.tipo === 'servicio' || (e.tipo === 'compra' && !!e.ordenServicio))) || (f === 'pagos' && e.tipo === 'pago');

export default function HistorialCliente({ clienteId, recarga = 0 }: { clienteId: string; recarga?: number }) {
  const [datos, setDatos] = useState<{ historial: EntradaHistorial[]; hayMas: boolean; conServicio: boolean } | null>(null);
  const [error, setError] = useState('');
  const [ahora] = useState(hoy);
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todo');
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set());

  useEffect(() => {
    let vigente = true;
    fetch(`/api/tenant/clientes/${clienteId}/historial`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'No se pudo cargar el historial.');
        if (vigente) setDatos(d);
      })
      .catch((e) => vigente && setError((e as Error).message));
    return () => {
      vigente = false;
    };
  }, [clienteId, recarga]);

  if (error) return <p style={{ color: '#b91c1c' }}>{error}</p>;
  if (!datos) return <div style={{ textAlign: 'center', padding: '1.5rem' }}><Loader2 className="spin" /></div>;

  const h = datos.historial;
  const compras = h.filter((e) => e.tipo === 'compra');
  const devoluciones = h.filter((e) => e.tipo === 'devolucion');
  const ordenes = h.filter((e) => e.tipo === 'servicio');
  const pagos = h.filter((e) => e.tipo === 'pago');
  const totalComprado = compras.reduce((s, e) => s + e.total, 0) - devoluciones.reduce((s, e) => s + e.total, 0);
  const ultima = compras[0];
  const visibles = h.filter((e) => delFiltro(e, filtro) && (!busqueda.trim() || coincide(textoEntrada(e), busqueda)));
  const alternar = (k: string) => setAbiertas((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const resumen = [
    { titulo: 'Total comprado', valor: formatMoney(totalComprado), detalle: `${compras.length} ${compras.length === 1 ? 'compra' : 'compras'}${devoluciones.length ? ` · ${devoluciones.length} devol.` : ''}` },
    { titulo: 'Última compra', valor: ultima ? haceCuanto(ultima.fecha, ahora) : '—', detalle: ultima ? fecha(ultima.fecha) : 'Todavía no compró' },
    ...(datos.conServicio ? [{ titulo: 'Servicio técnico', valor: String(ordenes.length), detalle: ordenes.length === 1 ? 'orden' : 'órdenes' }] : []),
    { titulo: 'Pagos a cuenta', valor: String(pagos.length), detalle: pagos[0] ? `último ${haceCuanto(pagos[0].fecha, ahora)}` : 'ninguno' },
  ];
  const FILTROS: { f: Filtro; etiqueta: string; n: number }[] = [
    { f: 'todo', etiqueta: 'Todo', n: h.length },
    { f: 'compras', etiqueta: 'Compras', n: compras.length + devoluciones.length },
    ...(datos.conServicio ? [{ f: 'servicio' as Filtro, etiqueta: 'Servicio técnico', n: ordenes.length }] : []),
    { f: 'pagos', etiqueta: 'Pagos a cuenta', n: pagos.length },
  ];

  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem', marginBottom: '1rem' }}>
        {resumen.map((r) => (
          <div key={r.titulo} className="card" style={{ padding: '0.8rem 1rem', margin: 0 }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>{r.titulo}</div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700 }}>{r.valor}</div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{r.detalle}</div>
          </div>
        ))}
      </div>

      <div className="card" style={{ padding: 0 }}>
        <div style={{ padding: '0.75rem 1rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center', borderBottom: '1px solid var(--border-color)' }}>
          <div role="tablist" aria-label="Qué mostrar" style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
            {FILTROS.map((x) => (
              <button key={x.f} type="button" role="tab" aria-selected={filtro === x.f} onClick={() => setFiltro(x.f)}
                className={`btn btn-sm ${filtro === x.f ? 'btn-primary' : 'btn-secondary'}`}>
                {x.etiqueta} <span style={{ opacity: 0.7 }}>({x.n})</span>
              </button>
            ))}
          </div>
          <div style={{ position: 'relative', flex: '1 1 240px' }}>
            <Search size={15} style={{ position: 'absolute', left: 10, top: 11, color: 'var(--text-muted)' }} />
            <input className="form-input" style={{ paddingLeft: 32 }} aria-label="Buscar en el historial del cliente"
              placeholder="Buscar: producto, comprobante, forma de pago, equipo… (ej: bujia)" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
          </div>
        </div>

        {h.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '2rem' }}>Todavía no compró nada{datos.conServicio ? ' ni dejó equipos en el taller' : ''}.</p>
        ) : visibles.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '2rem' }}>Nada coincide con lo que buscás.</p>
        ) : (
          <ol style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {visibles.map((e) => {
              const k = `${e.tipo}-${e.id}`;
              const abierta = abiertas.has(k);
              const desplegable = e.tipo !== 'pago';
              const negativo = e.tipo === 'devolucion' || e.tipo === 'pago';
              return (
                <li key={k} style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <div
                    role={desplegable ? 'button' : undefined} tabIndex={desplegable ? 0 : undefined} aria-expanded={desplegable ? abierta : undefined}
                    onClick={() => desplegable && alternar(k)}
                    onKeyDown={(ev) => desplegable && (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), alternar(k))}
                    style={{ display: 'flex', gap: '0.75rem', padding: '0.7rem 1rem', cursor: desplegable ? 'pointer' : 'default', alignItems: 'flex-start', background: abierta ? 'var(--bg-tertiary, #f8fafc)' : undefined }}
                  >
                    <div style={{ width: 16, paddingTop: 2, color: 'var(--text-muted)' }}>{desplegable && (abierta ? <ChevronDown size={16} /> : <ChevronRight size={16} />)}</div>
                    <div style={{ width: 96, flex: '0 0 auto' }}>
                      <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{fecha(e.fecha)}</div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{haceCuanto(e.fecha, ahora)}</div>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: '0.9rem' }}>
                        {e.tipo === 'servicio' ? <Wrench size={15} style={{ color: 'var(--primary)' }} />
                          : e.tipo === 'devolucion' ? <RotateCcw size={15} style={{ color: '#b45309' }} />
                          : e.tipo === 'pago' ? <Wallet size={15} style={{ color: '#15803d' }} />
                          : <Receipt size={15} style={{ color: 'var(--primary)' }} />}
                        <strong>{e.tipo === 'servicio' ? `Servicio técnico · Orden N° ${e.numero}` : e.tipo === 'devolucion' ? 'Devolución' : e.tipo === 'pago' ? 'Pago a cuenta' : 'Compra'}</strong>
                        {e.tipo === 'servicio' && <><BadgeEstado estado={e.estado} />{e.entregada && <span className="badge badge-success" style={{ fontSize: '0.68rem' }}>Entregada</span>}</>}
                        {(e.tipo === 'compra' || e.tipo === 'devolucion') && (
                          <>
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>{e.comprobante}</span>
                            <span className={`badge ${COLOR_PAGO[e.formaPago] ?? 'badge-info'}`} style={{ fontSize: '0.68rem' }}>{e.formaPago}</span>
                            {e.ordenServicio && <span className="badge badge-info" style={{ fontSize: '0.68rem' }}><Wrench size={10} /> Orden N° {e.ordenServicio.numero}</span>}
                          </>
                        )}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: abierta ? 'normal' : 'nowrap' }}>
                        {e.tipo === 'pago' ? `${e.concepto} · saldo después: ${formatMoney(e.saldo)}`
                          : e.tipo === 'servicio' ? [e.equipo, e.items.map((i) => i.nombre).join(', ')].filter(Boolean).join(' · ')
                          : e.items.map((i) => `${i.cantidad !== 1 ? `${i.cantidad} × ` : ''}${i.nombre}`).join(' · ')}
                      </div>
                    </div>
                    <div style={{ fontWeight: 700, whiteSpace: 'nowrap', color: e.tipo === 'devolucion' ? '#b45309' : e.tipo === 'pago' ? '#15803d' : undefined }}>
                      {negativo ? '−' : ''}{formatMoney(e.total)}
                    </div>
                  </div>

                  {abierta && desplegable && (
                    <div style={{ padding: '0 1rem 0.9rem 2.6rem', background: 'var(--bg-tertiary, #f8fafc)' }}>
                      {e.items.length > 0 && (
                        <table className="table" style={{ fontSize: '0.84rem', background: 'var(--bg-secondary, #fff)', marginBottom: '0.6rem' }}>
                          <thead><tr><th>Producto / trabajo</th><th style={{ textAlign: 'right' }}>Cant.</th>{e.tipo !== 'servicio' && <><th style={{ textAlign: 'right' }}>Precio unit.</th><th style={{ textAlign: 'right' }}>Subtotal</th></>}</tr></thead>
                          <tbody>
                            {e.items.map((i, n) => (
                              <tr key={n}>
                                <td>{i.nombre}</td>
                                <td style={{ textAlign: 'right' }}>{i.cantidad}</td>
                                {e.tipo !== 'servicio' && 'precioUnitario' in i && (
                                  <>
                                    <td style={{ textAlign: 'right' }}>{i.precioUnitario != null ? formatMoney(i.precioUnitario) : '—'}</td>
                                    <td style={{ textAlign: 'right', fontWeight: 600 }}>{i.subtotal != null ? formatMoney(i.subtotal) : '—'}</td>
                                  </>
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        {(e.tipo === 'compra' || e.tipo === 'devolucion') && (
                          <a href={`/dashboard/ventas/${e.id}/print`} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm"><FileText size={14} /> Ver comprobante</a>
                        )}
                        {e.tipo === 'compra' && e.ordenServicio && (
                          <Link href={`/dashboard/servicio/${e.ordenServicio.id}`} className="btn btn-secondary btn-sm"><Wrench size={14} /> Ver la orden N° {e.ordenServicio.numero}</Link>
                        )}
                        {e.tipo === 'servicio' && (
                          <Link href={`/dashboard/servicio/${e.id}`} className="btn btn-secondary btn-sm"><Wrench size={14} /> Ver la orden</Link>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        {datos.hayMas && <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', padding: '0.6rem 1rem' }}>Se muestran los últimos 100 movimientos de cada tipo.</p>}
      </div>
    </div>
  );
}
