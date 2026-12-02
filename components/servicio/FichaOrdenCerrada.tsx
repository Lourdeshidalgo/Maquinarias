'use client';

import Link from 'next/link';
import { ArrowLeft, Wrench, Printer, ClipboardList, History, Lock, Package, Hammer, CheckCircle2 } from 'lucide-react';
import { BadgeEstado } from '@/components/servicio/BadgeEstado';
import { infoModalidad, infoTipoOrden, totalesServicio } from '@/lib/servicio/estados';
import { formatMoney } from '@/lib/format';

// Ficha de una orden ya entregada (cobrada en el POS o entregada sin cobrar).
// Solo lectura: lo que se hizo y lo que se cobró queda tal cual, sin campos para editar.

type Evento = { id: string; estadoNuevo: string; detalle: string | null; usuario: string | null; createdAt: string };
export type OrdenCerrada = {
  id: string; numero: number; estado: string; createdAt: string; entregadoAt: string | null; eventos: Evento[];
  clienteId: string | null; clienteNombre: string; clienteTelefono: string;
  equipoTipo: string; equipoMarca: string; equipoModelo: string; equipoSerie: string; equipoHoras: string;
  fallaReportada: string; diagnostico: string; tecnico: string; observaciones: string; notasInternas: string;
  modalidad: string; tipoOrden: string; ordenExterna: string; accesorios: string;
  senaMonto: number; senaFormaPago: string | null;
  venta: { tipoComprobante: string; puntoVenta: number; numeroComprobante: number; total: number; fecha: string } | null;
  items: { tipo: 'REPUESTO' | 'MANO_OBRA' | 'OTRO'; descripcion: string; codigo?: string | null; cantidad: number; precioUnitario: number; aPedir?: boolean }[];
};

const fechaHora = (s: string) => new Date(s).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'short', timeStyle: 'short' });
const comprobante = (v: NonNullable<OrdenCerrada['venta']>) => `${v.tipoComprobante} ${String(v.puntoVenta).padStart(4, '0')}-${String(v.numeroComprobante).padStart(8, '0')}`;

function Dato({ etiqueta, valor, ancho }: { etiqueta: string; valor: React.ReactNode; ancho?: boolean }) {
  return (
    <div style={{ gridColumn: ancho ? '1 / -1' : undefined, minWidth: 0 }}>
      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>{etiqueta}</div>
      <div style={{ fontSize: '0.92rem', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{valor || <span style={{ color: 'var(--text-muted)' }}>—</span>}</div>
    </div>
  );
}

const grilla: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem 1rem' };

export default function FichaOrdenCerrada({ orden }: { orden: OrdenCerrada }) {
  const totales = totalesServicio(orden.items);
  const sena = Number(orden.senaMonto) || 0;
  const equipo = [orden.equipoTipo, orden.equipoMarca, orden.equipoModelo].filter(Boolean).join(' ');
  const entregada = orden.venta?.fecha ?? orden.entregadoAt;

  return (
    <div style={{ paddingBottom: '2rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
        <div>
          <Link href="/dashboard/servicio" style={{ color: 'var(--text-muted)', fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <ArrowLeft size={14} /> Servicio técnico
          </Link>
          <h2 style={{ fontSize: '1.6rem', marginTop: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <Wrench size={24} style={{ color: 'var(--primary)' }} />
            Orden N° {orden.numero}
            <BadgeEstado estado={orden.estado} />
            <span className="badge badge-success" style={{ fontSize: '0.75rem' }}>Entregada</span>
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{equipo}{orden.clienteNombre ? ` · ${orden.clienteNombre}` : ''}</p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <a href={`/dashboard/servicio/${orden.id}/ingreso`} target="_blank" rel="noreferrer" className="btn btn-secondary">
            <ClipboardList size={16} /> Comprobante de ingreso
          </a>
          {orden.items.length > 0 && (
            <a href={`/dashboard/servicio/${orden.id}/presupuesto`} target="_blank" rel="noreferrer" className="btn btn-secondary">
              <Printer size={16} /> Imprimir detalle
            </a>
          )}
        </div>
      </div>

      <div className="card" style={{ marginBottom: '1rem', background: '#f0fdf4', borderColor: '#bbf7d0', display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
        <CheckCircle2 size={22} style={{ color: '#15803d', flex: '0 0 auto', marginTop: 2 }} />
        <div style={{ fontSize: '0.9rem' }}>
          <strong>
            Entregada{entregada ? ` el ${fechaHora(entregada)}` : ''}
            {orden.venta ? <> · cobrada con {comprobante(orden.venta)} por {formatMoney(orden.venta.total)}</> : ' · sin cobrar (garantía o sin cargo)'}
          </strong>
          <div style={{ color: 'var(--text-muted)', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
            <Lock size={13} /> La orden está cerrada: no se puede modificar, así queda igual a lo que se entregó y se cobró.
            {orden.venta ? ' Si hay que corregir el cobro, se hace con una nota de crédito en Ventas.' : ''}
          </div>
        </div>
      </div>

      <div className="responsive-2col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
        <div className="card">
          <h3 style={{ marginBottom: '0.75rem' }}>Cliente</h3>
          <div style={grilla}>
            <Dato etiqueta="Nombre" valor={orden.clienteNombre} />
            <Dato etiqueta="Teléfono / WhatsApp" valor={orden.clienteTelefono} />
          </div>
        </div>
        <div className="card">
          <h3 style={{ marginBottom: '0.75rem' }}>Equipo</h3>
          <div style={grilla}>
            <Dato etiqueta="Tipo" valor={orden.equipoTipo} />
            <Dato etiqueta="Marca" valor={orden.equipoMarca} />
            <Dato etiqueta="Modelo" valor={orden.equipoModelo} />
            <Dato etiqueta="N° de serie / chasis" valor={orden.equipoSerie} />
            {orden.equipoHoras && <Dato etiqueta="Horas de uso" valor={orden.equipoHoras} />}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: '1rem' }}>
        <h3 style={{ marginBottom: '0.75rem' }}>Trabajo</h3>
        <div style={grilla}>
          <Dato etiqueta="Ingresó" valor={fechaHora(orden.createdAt)} />
          <Dato etiqueta="Tipo de orden" valor={`${infoTipoOrden(orden.tipoOrden).etiqueta}${orden.ordenExterna ? ` · N° externo ${orden.ordenExterna}` : ''}`} />
          <Dato etiqueta="Atención" valor={infoModalidad(orden.modalidad).etiqueta} />
          <Dato etiqueta="Técnico" valor={orden.tecnico} />
          <Dato etiqueta="Accesorios que dejó" valor={orden.accesorios} ancho />
          <Dato etiqueta="Falla que reportó el cliente" valor={orden.fallaReportada} ancho />
          <Dato etiqueta="Diagnóstico del técnico" valor={orden.diagnostico} ancho />
          {orden.observaciones && <Dato etiqueta="Observaciones para el cliente" valor={orden.observaciones} ancho />}
          {orden.notasInternas && <Dato etiqueta="Notas internas" valor={orden.notasInternas} ancho />}
        </div>
      </div>

      <div className="card" style={{ marginBottom: '1rem' }}>
        <h3 style={{ marginBottom: '0.75rem' }}>Lo que se hizo</h3>
        {orden.items.length === 0 ? (
          <p style={{ color: 'var(--text-muted)' }}>Sin repuestos ni mano de obra cargados.</p>
        ) : (
          <div className="table-container" style={{ margin: 0 }}>
            <table className="table" style={{ fontSize: '0.86rem' }}>
              <thead>
                <tr><th>Tipo</th><th>Descripción</th><th style={{ textAlign: 'right' }}>Cant.</th><th style={{ textAlign: 'right' }}>Precio unit.</th><th style={{ textAlign: 'right' }}>Subtotal</th></tr>
              </thead>
              <tbody>
                {orden.items.map((i, n) => (
                  <tr key={n}>
                    <td style={{ whiteSpace: 'nowrap', fontSize: '0.8rem' }}>
                      {i.tipo === 'REPUESTO' ? <><Package size={13} /> Repuesto</> : i.tipo === 'MANO_OBRA' ? <><Hammer size={13} /> Mano de obra</> : 'Otro'}
                    </td>
                    <td>
                      {i.descripcion}
                      {(i.codigo || i.aPedir) && (
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{[i.codigo, i.aPedir ? 'pedido al proveedor' : ''].filter(Boolean).join(' · ')}</div>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }}>{i.cantidad}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{formatMoney(i.precioUnitario)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 600, whiteSpace: 'nowrap' }}>{formatMoney(i.cantidad * i.precioUnitario)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
          <div style={{ minWidth: 260, fontSize: '0.92rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Repuestos</span><span>{formatMoney(totales.repuestos)}</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Mano de obra</span><span>{formatMoney(totales.manoObra)}</span></div>
            {totales.otros > 0 && <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Otros</span><span>{formatMoney(totales.otros)}</span></div>}
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-color)', marginTop: 6, paddingTop: 6, fontSize: '1.1rem' }}>
              <strong>Total (IVA incl.)</strong><strong>{formatMoney(totales.total)}</strong>
            </div>
            {sena > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                <span>Seña ({orden.senaFormaPago ?? 'Efectivo'})</span><span>−{formatMoney(sena)}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: 6 }}><History size={18} /> Historial</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {orden.eventos.map((e) => (
            <div key={e.id} style={{ display: 'flex', gap: '0.75rem', alignItems: 'baseline', flexWrap: 'wrap', fontSize: '0.86rem' }}>
              <span style={{ color: 'var(--text-muted)', minWidth: 110 }}>{fechaHora(e.createdAt)}</span>
              <BadgeEstado estado={e.estadoNuevo} />
              <span>{e.detalle ?? ''}</span>
              {e.usuario && <span style={{ color: 'var(--text-muted)' }}>· {e.usuario}</span>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
