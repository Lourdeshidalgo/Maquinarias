'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Loader2, Mail, MapPin, MessageCircle, Pencil, Phone, Plus, User } from 'lucide-react';
import { formatMoney } from '@/lib/format';
import FichaCliente from '@/components/clientes/FichaCliente';
import HistorialCliente from '@/components/clientes/HistorialCliente';

// Página de un cliente: sus datos, su cuenta corriente y todo lo que pasó con él
// (compras, devoluciones, servicio técnico y pagos).

type Cliente = {
  id: string; codigo: number | null; razonSocial: string; tipoDoc: string; nroDoc: string; condicionIva: string;
  telefono: string | null; celular: string | null; email: string | null; direccion: string | null; localidad: string | null;
  provincia: string | null; codigoPostal: string | null; notas: string | null;
  saldoCuentaCorriente: string | number; limiteCredito: string | number | null;
};

export default function ClientePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [error, setError] = useState('');
  const [recarga, setRecarga] = useState(0);
  const [editando, setEditando] = useState(false);
  const [pagando, setPagando] = useState(false);
  const [aviso, setAviso] = useState('');

  const cargar = useCallback(async () => {
    const r = await fetch(`/api/tenant/clientes/${id}`);
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || 'No se encontró el cliente.');
    return d as Cliente;
  }, [id]);

  useEffect(() => {
    let vigente = true;
    cargar().then((c) => vigente && setCliente(c)).catch((e) => vigente && setError((e as Error).message));
    return () => { vigente = false; };
  }, [cargar, recarga]);

  if (error) return <div className="card">{error} <Link href="/dashboard/clientes">Volver a Clientes</Link></div>;
  if (!cliente) return <div style={{ padding: '2rem', textAlign: 'center' }}><Loader2 className="spin" /></div>;

  const saldo = Number(cliente.saldoCuentaCorriente) || 0;
  const limite = cliente.limiteCredito != null && cliente.limiteCredito !== '' ? Number(cliente.limiteCredito) : null;
  const tel = cliente.celular || cliente.telefono;
  const whatsapp = (cliente.celular || '').replace(/\D/g, '');
  const sinDoc = cliente.tipoDoc === '99';
  const direccion = [cliente.direccion, cliente.localidad, cliente.provincia, cliente.codigoPostal && `CP ${cliente.codigoPostal}`].filter(Boolean).join(', ');

  return (
    <div>
      <Link href="/dashboard/clientes" style={{ color: 'var(--text-muted)', fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        <ArrowLeft size={14} /> Clientes
      </Link>

      <div className="card" style={{ marginTop: '0.5rem', marginBottom: '1rem', display: 'flex', gap: '1.5rem', flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <div style={{ minWidth: 260, flex: '1 1 380px' }}>
          <h2 style={{ fontSize: '1.6rem', display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0 }}>
            <User size={24} style={{ color: 'var(--primary)' }} /> {cliente.razonSocial}
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', margin: '0.25rem 0 0.75rem' }}>
            {cliente.codigo != null ? `Cliente N° ${cliente.codigo} · ` : ''}
            {sinDoc ? 'Sin documento' : `${cliente.tipoDoc} ${cliente.nroDoc}`} · {cliente.condicionIva}
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.88rem' }}>
            {tel && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Phone size={14} style={{ color: 'var(--text-muted)' }} /> {tel}
                {whatsapp && (
                  <a href={`https://wa.me/${whatsapp.startsWith('54') ? whatsapp : `549${whatsapp}`}`} target="_blank" rel="noreferrer"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: '#16a34a', fontSize: '0.82rem' }}>
                    <MessageCircle size={13} /> WhatsApp
                  </a>
                )}
              </span>
            )}
            {cliente.email && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Mail size={14} style={{ color: 'var(--text-muted)' }} /> {cliente.email}</span>}
            {direccion && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><MapPin size={14} style={{ color: 'var(--text-muted)' }} /> {direccion}</span>}
            {cliente.notas && <span style={{ color: 'var(--text-muted)', fontStyle: 'italic', marginTop: 4 }}>“{cliente.notas}”</span>}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.6rem', minWidth: 220 }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditando(true)}><Pencil size={14} /> Editar datos</button>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Saldo de cuenta corriente</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: saldo > 0 ? '#dc2626' : saldo < 0 ? '#15803d' : undefined }}>{formatMoney(saldo)}</div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              {saldo > 0 ? 'Debe' : saldo < 0 ? 'A favor del cliente' : 'Sin deuda'}{limite ? ` · límite ${formatMoney(limite)}` : ''}
            </div>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setPagando(true)}><Plus size={14} /> Registrar pago</button>
        </div>
      </div>

      {aviso && <div className="card" style={{ background: '#f0fdf4', color: '#15803d', marginBottom: '1rem', padding: '0.7rem 1rem' }}>{aviso}</div>}

      <HistorialCliente clienteId={id} recarga={recarga} />

      {editando && (
        <FichaCliente
          clienteId={id}
          onCerrar={() => setEditando(false)}
          onGuardado={(msg) => { setEditando(false); setAviso(msg); setRecarga((r) => r + 1); }}
        />
      )}
      {pagando && (
        <RegistrarPago
          cliente={cliente} saldo={saldo}
          onCerrar={() => setPagando(false)}
          onGuardado={(importe) => { setPagando(false); setAviso(`Se registró un pago de ${formatMoney(importe)}.`); setRecarga((r) => r + 1); }}
        />
      )}
    </div>
  );
}

function RegistrarPago({ cliente, saldo, onCerrar, onGuardado }: { cliente: Cliente; saldo: number; onCerrar: () => void; onGuardado: (importe: number) => void }) {
  const [importe, setImporte] = useState('');
  const [concepto, setConcepto] = useState('Cobro en efectivo - Recibo interno');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    setError('');
    try {
      const r = await fetch('/api/tenant/cuentas-corrientes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clienteId: cliente.id, importe: parseFloat(importe), concepto }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'No se pudo guardar el pago.');
      onGuardado(parseFloat(importe));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: 440 }}>
        <div className="modal-header">
          <h3>💵 Registrar pago a cuenta</h3>
          <button type="button" onClick={onCerrar} className="btn btn-secondary btn-sm" style={{ padding: '0.25rem 0.5rem' }}>✕</button>
        </div>
        <form onSubmit={guardar}>
          <div className="modal-body">
            <p style={{ marginTop: 0, fontSize: '0.9rem' }}>{cliente.razonSocial} · saldo actual <strong>{formatMoney(saldo)}</strong></p>
            {error && <div style={{ padding: '0.6rem', background: '#fee2e2', color: '#b91c1c', borderRadius: 'var(--radius-sm)', marginBottom: '0.75rem', fontSize: '0.88rem' }}>{error}</div>}
            <div className="form-group">
              <label className="form-label">Importe ($)</label>
              <input className="form-input" type="number" min="0.01" step="0.01" required autoFocus aria-label="Importe del pago" value={importe} onChange={(e) => setImporte(e.target.value)} />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Concepto</label>
              <input className="form-input" aria-label="Concepto del pago" value={concepto} onChange={(e) => setConcepto(e.target.value)} />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" onClick={onCerrar} className="btn btn-secondary" disabled={guardando}>Cancelar</button>
            <button type="submit" className="btn btn-primary" disabled={guardando || !importe}>
              {guardando ? <Loader2 size={16} className="spin" /> : null} Registrar pago
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
