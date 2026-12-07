'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowLeft, ArrowUp, Camera, FileText, ImageOff, Link2, Loader2, Plus, Repeat2, Save, ShoppingCart, Trash2, X } from 'lucide-react';
import { useToast } from '@/components/Toast';
import { esPdf } from '@/lib/despieces/dibujo';
import { useConfirm } from '@/components/ConfirmDialog';
import { formatMoney } from '@/lib/format';

// Ficha de un despiece: el dibujo (si tiene) al lado de la lista de piezas. Cada pieza muestra
// del producto vinculado su stock (en rojo si no hay), precio y ubicación, y sus variantes.
// Las piezas se editan en la lista y se guardan juntas. Tocando el repuesto se abren sus opciones:
// el original, sus variantes y las alternativas cargadas (para cuando no hay stock del original).

type ProductoPieza = {
  id: string; codigo: string; nombre: string; stockActual: number; precioVenta: number; ubicacion: string | null;
  soloCatalogo: boolean; grupoId: string | null; varianteTipo: string | null; rojo: boolean;
  tipo?: string; venderPrimero?: boolean;
};
type Pieza = {
  key: string; posicion: string; descripcion: string; cantidad: string; nota: string;
  producto: ProductoPieza | null; variantes: ProductoPieza[]; alternativas: ProductoPieza[];
};
type Ficha = {
  id: string; marca: string; modelo: string; imagenUrl: string | null; notas: string | null;
  producto: { id: string; codigo: string; nombre: string } | null;
};

let contador = 0;
const nuevaKey = () => `p${++contador}`;
const ROJO = '#b91c1c';
const cant = (v: number) => v.toLocaleString('es-AR', { maximumFractionDigits: 3 });

export default function FichaDespiecePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { showToast, toastNode } = useToast(5000);
  const { confirm, confirmNode } = useConfirm();
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [cabecera, setCabecera] = useState({ marca: '', modelo: '', notas: '' });
  const [piezas, setPiezas] = useState<Pieza[]>([]);
  const [cambios, setCambios] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [vinculando, setVinculando] = useState<string | null>(null); // key de la pieza (o 'nueva')
  const [opciones, setOpciones] = useState<number | null>(null); // n° de fila de la pieza con sus opciones abiertas (sobrevive al recargar)
  const [buscandoAlternativa, setBuscandoAlternativa] = useState(false);

  const aplicar = useCallback((f: Ficha & { items: { posicion: string | null; descripcion: string; cantidad: number; nota: string | null; producto: ProductoPieza | null; variantes: ProductoPieza[]; alternativas?: ProductoPieza[] }[] }) => {
    setFicha(f);
    setCabecera({ marca: f.marca, modelo: f.modelo, notas: f.notas ?? '' });
    setPiezas(
      f.items.map((i) => ({
        key: nuevaKey(), posicion: i.posicion ?? '', descripcion: i.descripcion, cantidad: String(i.cantidad), nota: i.nota ?? '',
        producto: i.producto, variantes: i.variantes, alternativas: i.alternativas ?? [],
      }))
    );
    setCambios(false);
  }, []);

  const traer = useCallback(async () => {
    const r = await fetch(`/api/tenant/despieces/${id}`);
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || 'No se pudo cargar el despiece.');
    return d.despiece;
  }, [id]);
  const cargar = async () => aplicar(await traer());

  useEffect(() => {
    let vigente = true;
    traer()
      .then((f) => vigente && aplicar(f))
      .catch((e) => vigente && showToast((e as Error).message, 'error'));
    return () => {
      vigente = false;
    };
  }, [traer, aplicar, showToast]);

  const cambiar = (key: string, c: Partial<Pieza>) => {
    setPiezas((l) => l.map((p) => (p.key === key ? { ...p, ...c } : p)));
    setCambios(true);
  };
  const mover = (key: string, d: -1 | 1) => {
    setPiezas((l) => {
      const i = l.findIndex((p) => p.key === key);
      const j = i + d;
      if (i < 0 || j < 0 || j >= l.length) return l;
      const n = [...l];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
    setCambios(true);
  };
  const quitar = (key: string) => {
    setPiezas((l) => l.filter((p) => p.key !== key));
    setCambios(true);
  };

  const guardar = async (lista: Pieza[] = piezas, mensaje = 'Despiece guardado.') => {
    setGuardando(true);
    try {
      const r = await fetch(`/api/tenant/despieces/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...cabecera,
          items: lista.map((p) => ({
            posicion: p.posicion, descripcion: p.descripcion, cantidad: p.cantidad, nota: p.nota, productoId: p.producto?.id ?? null,
            alternativas: p.alternativas.map((a) => a.id),
          })),
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'No se pudo guardar.');
      await cargar();
      showToast(mensaje, 'success');
    } catch (e) {
      showToast((e as Error).message, 'error');
    } finally {
      setGuardando(false);
    }
  };

  const cambiarDibujo = async (archivo: File) => {
    setSubiendo(true);
    try {
      const blob = await subirDibujo(id, archivo);
      const r = await fetch(`/api/tenant/despieces/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ imagenUrl: blob.url }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'No se pudo guardar el dibujo.');
      setFicha((f) => (f ? { ...f, imagenUrl: blob.url } : f));
    } catch (e) {
      showToast((e as Error).message || 'No se pudo subir el dibujo.', 'error');
    } finally {
      setSubiendo(false);
    }
  };

  const borrar = async () => {
    const ok = await confirm({
      title: 'Borrar despiece',
      message: `Se borra el despiece de ${ficha?.marca} ${ficha?.modelo} con sus piezas. Los productos de Stock no se tocan.`,
      confirmText: 'Borrar',
    });
    if (!ok) return;
    const r = await fetch(`/api/tenant/despieces/${id}`, { method: 'DELETE' });
    if (r.ok) router.push('/dashboard/despieces');
    else showToast((await r.json().catch(() => ({}))).error || 'No se pudo borrar.', 'error');
  };

  // Pieza elegida en el buscador: vincula la existente o agrega una nueva al final.
  const elegirProducto = (p: ProductoPieza) => {
    if (vinculando && vinculando !== 'nueva') {
      cambiar(vinculando, { producto: p, variantes: [], alternativas: piezas.find((x) => x.key === vinculando)?.alternativas.filter((a) => a.id !== p.id) ?? [] });
    } else {
      setPiezas((l) => [...l, { key: nuevaKey(), posicion: '', descripcion: p.nombre, cantidad: '1', nota: '', producto: p, variantes: [], alternativas: [] }]);
      setCambios(true);
    }
    setVinculando(null);
  };

  // Las alternativas se guardan enseguida (junto con lo demás que haya cambiado en la ficha).
  const cambiarAlternativas = async (key: string, alternativas: ProductoPieza[], mensaje: string) => {
    const lista = piezas.map((p) => (p.key === key ? { ...p, alternativas } : p));
    setPiezas(lista);
    setCambios(true); // si no se puede guardar, queda como cambio pendiente
    await guardar(lista, mensaje);
  };
  const agregarAlternativa = (p: ProductoPieza) => {
    setBuscandoAlternativa(false);
    const pieza = opciones === null ? undefined : piezas[opciones];
    if (!pieza) return;
    if (pieza.producto?.id === p.id || pieza.alternativas.some((a) => a.id === p.id)) {
      showToast('Ese repuesto ya está en las opciones de la pieza.', 'info');
      return;
    }
    cambiarAlternativas(pieza.key, [...pieza.alternativas, p], `Alternativa agregada: ${p.nombre}.`);
  };
  const piezaOpciones = opciones === null ? null : (piezas[opciones] ?? null);

  if (!ficha) return <div style={{ padding: '2rem', textAlign: 'center' }}><Loader2 className="spin" /></div>;

  return (
    <div style={{ paddingBottom: '4rem' }}>
      {toastNode}
      {confirmNode}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
        <Link href="/dashboard/despieces" className="btn btn-secondary btn-sm"><ArrowLeft size={14} /> Despieces</Link>
        <button type="button" className="btn btn-secondary btn-sm" style={{ color: ROJO }} onClick={borrar}><Trash2 size={14} /> Borrar despiece</button>
      </div>

      <div className="card" style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: '1rem' }}>
        <div className="form-group" style={{ margin: 0, flex: '1 1 160px' }}>
          <label className="form-label" htmlFor="marca">Marca</label>
          <input id="marca" className="form-input" value={cabecera.marca} onChange={(e) => { setCabecera({ ...cabecera, marca: e.target.value }); setCambios(true); }} />
        </div>
        <div className="form-group" style={{ margin: 0, flex: '1 1 160px' }}>
          <label className="form-label" htmlFor="modelo">Modelo</label>
          <input id="modelo" className="form-input" value={cabecera.modelo} onChange={(e) => { setCabecera({ ...cabecera, modelo: e.target.value }); setCambios(true); }} />
        </div>
        <div className="form-group" style={{ margin: 0, flex: '3 1 300px' }}>
          <label className="form-label" htmlFor="notas">Notas</label>
          <input id="notas" className="form-input" value={cabecera.notas} onChange={(e) => { setCabecera({ ...cabecera, notas: e.target.value }); setCambios(true); }} placeholder="Años, versión, observaciones…" />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 2fr)', gap: '1rem', alignItems: 'start' }} className="despiece-ficha">
        {/* Dibujo */}
        <div className="card" style={{ margin: 0, position: 'sticky', top: 0 }}>
          <div style={{ minHeight: 220, borderRadius: 'var(--radius-md)', background: 'var(--bg-tertiary)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: '0.5rem' }}>
            {ficha.imagenUrl && esPdf(ficha.imagenUrl)
              ? <iframe src={`${ficha.imagenUrl}#view=FitH`} title={`Despiece ${ficha.marca} ${ficha.modelo}`} style={{ width: '100%', height: '75vh', border: 'none', display: 'block', background: '#fff' }} />
              : ficha.imagenUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <a href={ficha.imagenUrl} target="_blank" rel="noreferrer"><img src={ficha.imagenUrl} alt={`Despiece ${ficha.marca} ${ficha.modelo}`} style={{ maxWidth: '100%', display: 'block' }} /></a>
                : <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: 6 }}><ImageOff size={18} /> Sin dibujo</span>}
          </div>
          {ficha.imagenUrl && esPdf(ficha.imagenUrl) && (
            <a href={ficha.imagenUrl} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm" style={{ width: '100%', justifyContent: 'center', marginBottom: '0.4rem' }}>
              <FileText size={14} /> Abrir el PDF en grande
            </a>
          )}
          <label className="btn btn-secondary btn-sm" style={{ cursor: subiendo ? 'wait' : 'pointer', width: '100%', justifyContent: 'center' }}>
            {subiendo ? <Loader2 size={14} className="spin" /> : <Camera size={14} />} {ficha.imagenUrl ? 'Cambiar dibujo' : 'Subir dibujo'} <span style={{ fontWeight: 400, opacity: 0.75 }}>(foto o PDF)</span>
            <input type="file" accept="image/*,application/pdf,.pdf" hidden disabled={subiendo} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) cambiarDibujo(f); }} />
          </label>
        </div>

        {/* Piezas */}
        <div className="card" style={{ margin: 0 }}>
          <div className="table-container">
            <table className="table">
              <thead>
                <tr>
                  <th style={{ width: 60 }}>Pos.</th><th>Pieza</th><th style={{ width: 70 }}>Cant.</th><th>Stock · precio · ubicación</th><th style={{ width: 1 }}></th>
                </tr>
              </thead>
              <tbody>
                {piezas.length === 0 && (
                  <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '1.5rem' }}>Todavía no hay piezas. Agregalas abajo, buscando el repuesto en Stock.</td></tr>
                )}
                {piezas.map((p, i) => (
                  <tr key={p.key}>
                    <td><input className="form-input" style={{ padding: '0.3rem 0.4rem' }} aria-label="Posición en el dibujo" value={p.posicion} onChange={(e) => cambiar(p.key, { posicion: e.target.value })} /></td>
                    <td>
                      <input className="form-input" style={{ padding: '0.3rem 0.45rem' }} aria-label="Descripción de la pieza" value={p.descripcion} onChange={(e) => cambiar(p.key, { descripcion: e.target.value })} />
                      <input className="form-input" style={{ padding: '0.2rem 0.45rem', marginTop: 4, fontSize: '0.78rem' }} aria-label="Nota" placeholder="Nota (opcional)" value={p.nota} onChange={(e) => cambiar(p.key, { nota: e.target.value })} />
                    </td>
                    <td><input className="form-input" inputMode="decimal" style={{ padding: '0.3rem 0.4rem', textAlign: 'right' }} aria-label="Cantidad" value={p.cantidad} onChange={(e) => cambiar(p.key, { cantidad: e.target.value.replace(/[^\d.,]/g, '') })} /></td>
                    <td style={{ fontSize: '0.8rem' }}>
                      <button
                        type="button" onClick={() => setOpciones(i)} title="Ver el repuesto y sus alternativas"
                        style={{ display: 'block', width: '100%', textAlign: 'left', background: 'transparent', border: 'none', padding: 0, cursor: 'pointer', color: 'inherit', font: 'inherit' }}
                      >
                        {p.producto ? (
                          <InfoProducto p={p.producto} />
                        ) : (
                          <span style={{ color: '#b45309' }}>No está en Stock</span>
                        )}
                        {p.variantes.length > 1 && (
                          <div style={{ marginTop: 4, paddingLeft: 8, borderLeft: '2px solid var(--border-color)' }}>
                            {p.variantes.filter((v) => v.id !== p.producto?.id).map((v) => (
                              <div key={v.id} style={{ marginTop: 2 }}>
                                <span className="badge badge-info" style={{ fontSize: '0.6rem', marginRight: 4 }}>{v.tipo ?? 'Sin tipo'}</span>
                                <InfoProducto p={v} />
                              </div>
                            ))}
                          </div>
                        )}
                        <ResumenAlternativas p={p} />
                      </button>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'flex', gap: 3 }}>
                        <button type="button" className="btn btn-secondary btn-sm" style={{ padding: '0.25rem 0.4rem' }} disabled={i === 0} onClick={() => mover(p.key, -1)} aria-label="Subir"><ArrowUp size={13} /></button>
                        <button type="button" className="btn btn-secondary btn-sm" style={{ padding: '0.25rem 0.4rem' }} disabled={i === piezas.length - 1} onClick={() => mover(p.key, 1)} aria-label="Bajar"><ArrowDown size={13} /></button>
                        <button type="button" className="btn btn-secondary btn-sm" style={{ padding: '0.25rem 0.4rem' }} onClick={() => setVinculando(p.key)} title={p.producto ? 'Cambiar el repuesto de esta pieza (reemplaza al actual)' : 'Vincular a un producto de Stock'} aria-label="Vincular producto"><Link2 size={13} /></button>
                        <button type="button" className="btn btn-secondary btn-sm" style={{ padding: '0.25rem 0.4rem' }} onClick={() => setOpciones(i)} title="Alternativas: repuestos que sirven en lugar de este" aria-label={`Alternativas de ${p.descripcion}`}><Repeat2 size={13} /></button>
                        {p.producto && !p.producto.soloCatalogo && (
                          <Link href={`/dashboard/ventas?agregar=${p.producto.id}`} className="btn btn-primary btn-sm" style={{ padding: '0.25rem 0.4rem' }} title="Agregar a la venta (abre el Punto de venta)" aria-label={`Agregar ${p.descripcion} a la venta`}>
                            <ShoppingCart size={13} />
                          </Link>
                        )}
                        <button type="button" className="btn btn-secondary btn-sm" style={{ padding: '0.25rem 0.4rem', color: ROJO }} onClick={() => quitar(p.key)} aria-label={`Quitar ${p.descripcion}`}><Trash2 size={13} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.75rem' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setVinculando('nueva')}><Plus size={16} /> Agregar pieza de Stock</button>
            <button
              type="button" className="btn btn-secondary"
              onClick={() => { setPiezas((l) => [...l, { key: nuevaKey(), posicion: '', descripcion: '', cantidad: '1', nota: '', producto: null, variantes: [], alternativas: [] }]); setCambios(true); }}
            >
              <Plus size={16} /> Pieza que no está en Stock
            </button>
          </div>
        </div>
      </div>

      <div style={{
        position: 'sticky', bottom: 0, marginTop: '1rem', background: 'var(--bg-secondary, #fff)', borderTop: '1px solid var(--border-color)',
        padding: '0.75rem 1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', borderRadius: 'var(--radius-md)',
      }}>
        <span style={{ color: cambios ? '#b45309' : 'var(--text-muted)', fontSize: '0.88rem' }}>{cambios ? 'Hay cambios sin guardar.' : 'Todo guardado.'}</span>
        <button type="button" className="btn btn-primary" onClick={() => guardar()} disabled={guardando || !cambios}>
          {guardando ? <Loader2 size={16} className="spin" /> : <Save size={16} />} Guardar cambios
        </button>
      </div>

      {vinculando && <BuscarProducto onElegir={elegirProducto} onCerrar={() => setVinculando(null)} />}
      {piezaOpciones && !buscandoAlternativa && (
        <OpcionesPieza
          pieza={piezaOpciones} guardando={guardando}
          onAgregar={() => setBuscandoAlternativa(true)}
          onQuitar={(a) => cambiarAlternativas(piezaOpciones.key, piezaOpciones.alternativas.filter((x) => x.id !== a.id), `Se quitó ${a.nombre} de las alternativas.`)}
          onCerrar={() => setOpciones(null)}
        />
      )}
      {piezaOpciones && buscandoAlternativa && (
        <BuscarProducto titulo={`Alternativa para «${piezaOpciones.descripcion}»`} onElegir={agregarAlternativa} onCerrar={() => setBuscandoAlternativa(false)} />
      )}
    </div>
  );
}

function InfoProducto({ p }: { p: ProductoPieza }) {
  return (
    <span>
      <code style={{ fontSize: '0.72rem' }}>{p.codigo}</code>{' '}
      <span style={{ fontWeight: 600, color: p.rojo ? ROJO : undefined }}>
        {p.soloCatalogo ? 'solo en lista' : `stock ${cant(p.stockActual)}`}
      </span>
      {' · '}{formatMoney(p.precioVenta)}
      {p.ubicacion ? ` · ${p.ubicacion}` : ''}
      {p.venderPrimero && <span className="badge badge-success" style={{ fontSize: '0.6rem', marginLeft: 4 }}>Vender primero</span>}
    </span>
  );
}

/** Debajo del repuesto: cuántas alternativas tiene y si alguna tiene stock. */
function ResumenAlternativas({ p }: { p: Pieza }) {
  const n = p.alternativas.length;
  const conStock = p.alternativas.filter((a) => !a.rojo).length;
  const faltaOriginal = !p.producto || p.producto.rojo;
  if (!n) return <div style={{ marginTop: 4, fontSize: '0.72rem', color: 'var(--text-muted)' }}>Sin alternativas · tocá para agregar</div>;
  return (
    <div style={{ marginTop: 4, fontSize: '0.74rem', fontWeight: 600, color: conStock ? '#15803d' : 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
      <Repeat2 size={12} /> {n} alternativa{n === 1 ? '' : 's'}{conStock ? ` · ${conStock} con stock` : ' · sin stock'}
      {faltaOriginal && conStock > 0 && <span className="badge badge-success" style={{ fontSize: '0.6rem' }}>Usar alternativa</span>}
    </div>
  );
}

/** Una opción de la pieza: nombre, stock/precio/ubicación y botón para venderla. */
function FilaOpcion({ p, etiqueta, onQuitar }: { p: ProductoPieza; etiqueta?: string; onQuitar?: () => void }) {
  return (
    <li style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '0.55rem 0.25rem', borderBottom: '1px solid var(--border-color)' }}>
      <span style={{ minWidth: 0 }}>
        {etiqueta && <span className="badge badge-info" style={{ fontSize: '0.6rem', marginRight: 4 }}>{etiqueta}</span>}
        <strong style={{ color: p.rojo ? ROJO : undefined }}>{p.nombre}</strong>
        <br />
        <span style={{ fontSize: '0.8rem' }}><InfoProducto p={p} /></span>
      </span>
      <span style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
        {!p.soloCatalogo && (
          <Link href={`/dashboard/ventas?agregar=${p.id}`} className="btn btn-primary btn-sm" style={{ padding: '0.25rem 0.5rem' }} title="Agregar a la venta (abre el Punto de venta)">
            <ShoppingCart size={13} /> Vender
          </Link>
        )}
        {onQuitar && (
          <button type="button" className="btn btn-secondary btn-sm" style={{ padding: '0.25rem 0.4rem', color: ROJO }} onClick={onQuitar} title="Quitar de las alternativas" aria-label={`Quitar ${p.nombre} de las alternativas`}>
            <X size={13} />
          </button>
        )}
      </span>
    </li>
  );
}

/** Ventana con todo lo que sirve para la pieza: el original, sus variantes y las alternativas. */
function OpcionesPieza({ pieza, guardando, onAgregar, onQuitar, onCerrar }: {
  pieza: Pieza; guardando: boolean; onAgregar: () => void; onQuitar: (a: ProductoPieza) => void; onCerrar: () => void;
}) {
  const variantes = pieza.variantes.filter((v) => v.id !== pieza.producto?.id);
  const faltaOriginal = !pieza.producto || pieza.producto.rojo;
  const conStock = pieza.alternativas.filter((a) => !a.rojo);
  return (
    <div className="modal-overlay" onClick={onCerrar}>
      <div className="modal-content" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{pieza.posicion ? `${pieza.posicion} · ` : ''}{pieza.descripcion || 'Pieza'}</h3>
          <button type="button" onClick={onCerrar} className="btn btn-secondary btn-sm" style={{ padding: '0.25rem 0.5rem' }} aria-label="Cerrar">✕</button>
        </div>
        <div className="modal-body" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
          {faltaOriginal && (
            <div style={{ padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-md)', marginBottom: '0.75rem', fontSize: '0.85rem', background: conStock.length ? '#f0fdf4' : '#fef2f2', color: conStock.length ? '#166534' : ROJO }}>
              {conStock.length
                ? `No hay stock del original. Podés ofrecer: ${conStock.map((a) => a.nombre).join(', ')}.`
                : 'No hay stock del original ni de las alternativas cargadas.'}
            </div>
          )}

          <h4 style={{ margin: '0 0 0.25rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>Repuesto del despiece</h4>
          <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 1rem' }}>
            {pieza.producto
              ? <FilaOpcion p={pieza.producto} />
              : <li style={{ color: '#b45309', padding: '0.5rem 0.25rem' }}>No está en Stock (vinculalo con el botón de la cadenita).</li>}
            {variantes.map((v) => <FilaOpcion key={v.id} p={v} etiqueta={v.tipo ?? 'Variante'} />)}
          </ul>

          <h4 style={{ margin: '0 0 0.25rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>Alternativas (sirven en su lugar)</h4>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {pieza.alternativas.length === 0 && <li style={{ color: 'var(--text-muted)', padding: '0.5rem 0.25rem', fontSize: '0.85rem' }}>Todavía no hay alternativas para esta pieza.</li>}
            {pieza.alternativas.map((a) => <FilaOpcion key={a.id} p={a} onQuitar={guardando ? undefined : () => onQuitar(a)} />)}
          </ul>
          <button type="button" className="btn btn-secondary" style={{ marginTop: '0.75rem' }} onClick={onAgregar} disabled={guardando}>
            {guardando ? <Loader2 size={16} className="spin" /> : <Plus size={16} />} Agregar alternativa
          </button>
        </div>
      </div>
    </div>
  );
}

/** Buscador de productos de Stock (la búsqueda de siempre, también los de catálogo). */
function BuscarProducto({ onElegir, onCerrar, titulo = 'Elegí el repuesto' }: { onElegir: (p: ProductoPieza) => void; onCerrar: () => void; titulo?: string }) {
  const [q, setQ] = useState('');
  const [resultados, setResultados] = useState<ProductoPieza[]>([]);

  useEffect(() => {
    if (!q.trim()) return;
    let vigente = true;
    const t = setTimeout(async () => {
      const params = new URLSearchParams({ page: '1', pageSize: '15', vista: 'maquinaria', search: q.trim() });
      const r = await fetch(`/api/tenant/productos?${params}`);
      const d = await r.json().catch(() => ({}));
      if (!vigente) return;
      const items = (d.items ?? []) as Record<string, unknown>[];
      setResultados(items.map((p) => ({
        id: String(p.id), codigo: String(p.codigo), nombre: String(p.nombre),
        stockActual: parseFloat(String(p.stockActual)) || 0, precioVenta: parseFloat(String(p.precioVenta)) || 0,
        ubicacion: (p.ubicacion as string | null) ?? null, soloCatalogo: !!p.soloCatalogo,
        grupoId: (p.grupoId as string | null) ?? null, varianteTipo: (p.varianteTipo as string | null) ?? null,
        rojo: !!p.soloCatalogo || (parseFloat(String(p.stockActual)) || 0) <= 0,
      })));
    }, 300);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [q]);

  return (
    <div className="modal-overlay" onClick={onCerrar}>
      <div className="modal-content" style={{ maxWidth: 600 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{titulo}</h3>
          <button type="button" onClick={onCerrar} className="btn btn-secondary btn-sm" style={{ padding: '0.25rem 0.5rem' }} aria-label="Cerrar">✕</button>
        </div>
        <div className="modal-body" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
          <input className="form-input" autoFocus placeholder="Nombre, código, N° de parte, modelo…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar repuesto" />
          <ul style={{ listStyle: 'none', padding: 0, margin: '0.75rem 0 0' }}>
            {q.trim() && resultados.length === 0 && <li style={{ color: 'var(--text-muted)' }}>Sin resultados.</li>}
            {resultados.map((p) => (
              <li key={p.id}>
                <button
                  type="button" onClick={() => onElegir(p)}
                  style={{ display: 'flex', justifyContent: 'space-between', gap: 8, width: '100%', padding: '0.45rem 0.25rem', border: 'none', borderBottom: '1px solid var(--border-color)', background: 'transparent', cursor: 'pointer', textAlign: 'left' }}
                >
                  <span><strong style={{ color: p.rojo ? ROJO : undefined }}>{p.nombre}</strong><br /><InfoProducto p={p} /></span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/** Sube el dibujo a Vercel Blob (directo desde el navegador). */
async function subirDibujo(despieceId: string, archivo: File) {
  const { upload } = await import('@vercel/blob/client');
  const ext = ((archivo.name.match(/\.([a-zA-Z0-9]+)$/) || [])[1] || (archivo.type === 'application/pdf' ? 'pdf' : 'jpg')).toLowerCase();
  return upload(`despieces/${despieceId}/${Date.now()}.${ext}`, archivo, {
    access: 'public',
    handleUploadUrl: '/api/tenant/despieces/imagen',
    clientPayload: JSON.stringify({ despieceId }),
  });
}
