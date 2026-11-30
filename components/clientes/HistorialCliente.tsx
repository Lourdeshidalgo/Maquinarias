'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, Receipt, RotateCcw, Wrench } from 'lucide-react';
import { formatMoney } from '@/lib/format';
import { haceCuanto, type EntradaHistorial } from '@/lib/clientes/historial';
import { BadgeEstado } from '@/components/servicio/BadgeEstado';

// Historial del cliente: qué compró, hace cuánto, cómo pagó y su servicio técnico.
// Para la garantía: "¿cuándo se lo llevó?".

const fecha = (s: string) => new Date(s).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' });

export default function HistorialCliente({ clienteId }: { clienteId: string }) {
  const [datos, setDatos] = useState<{ historial: EntradaHistorial[]; hayMas: boolean; conServicio: boolean } | null>(null);
  const [error, setError] = useState('');
  const [hoy] = useState(() => new Date());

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
  }, [clienteId]);

  if (error) return <p style={{ color: '#b91c1c' }}>{error}</p>;
  if (!datos) return <div style={{ textAlign: 'center', padding: '1.5rem' }}><Loader2 className="spin" /></div>;
  if (!datos.historial.length) {
    return <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '1.5rem' }}>Todavía no compró nada{datos.conServicio ? ' ni dejó equipos en el taller' : ''}.</p>;
  }

  const compras = datos.historial.filter((e) => e.tipo === 'compra');
  const ultima = compras[0];
  return (
    <div>
      <p style={{ marginTop: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
        {compras.length} {compras.length === 1 ? 'compra' : 'compras'}
        {ultima ? ` · la última ${haceCuanto(ultima.fecha, hoy)} (${fecha(ultima.fecha)})` : ''}
        {datos.hayMas ? ' · se muestran las últimas 100' : ''}
      </p>
      <ol style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {datos.historial.map((e) => (
          <li key={`${e.tipo}-${e.id}`} style={{ display: 'flex', gap: '0.75rem', padding: '0.65rem 0', borderBottom: '1px solid var(--border-color)' }}>
            <div style={{ width: 92, flex: '0 0 auto' }}>
              <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{fecha(e.fecha)}</div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{haceCuanto(e.fecha, hoy)}</div>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              {e.tipo === 'servicio' ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: '0.88rem' }}>
                    <Wrench size={14} style={{ color: 'var(--primary)' }} />
                    <strong>Servicio técnico</strong>
                    <Link href={`/dashboard/servicio/${e.id}`}>Orden N° {e.numero}</Link>
                    <BadgeEstado estado={e.estado} />
                    {e.entregada && <span className="badge badge-success" style={{ fontSize: '0.68rem' }}>Entregada</span>}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 2 }}>{e.equipo}</div>
                </>
              ) : (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: '0.88rem' }}>
                    {e.tipo === 'devolucion' ? <RotateCcw size={14} style={{ color: '#b45309' }} /> : <Receipt size={14} style={{ color: 'var(--primary)' }} />}
                    <strong>{e.tipo === 'devolucion' ? 'Devolución' : 'Compra'}</strong>
                    <span style={{ color: 'var(--text-muted)' }}>{e.comprobante}</span>
                    <span className="badge badge-info" style={{ fontSize: '0.68rem' }}>{e.formaPago}</span>
                    {e.ordenServicio && <Link href={`/dashboard/servicio/${e.ordenServicio.id}`} style={{ fontSize: '0.8rem' }}>cobro de la orden N° {e.ordenServicio.numero}</Link>}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 2 }}>
                    {e.items.slice(0, 4).map((i) => `${i.cantidad !== 1 ? `${i.cantidad} × ` : ''}${i.nombre}`).join(' · ')}
                    {e.items.length > 4 ? ` · y ${e.items.length - 4} más` : ''}
                  </div>
                </>
              )}
            </div>
            <div style={{ fontWeight: 700, whiteSpace: 'nowrap', color: e.tipo === 'devolucion' ? '#b45309' : undefined }}>
              {e.tipo === 'devolucion' ? '−' : ''}{formatMoney(e.total)}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
