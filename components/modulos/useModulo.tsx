'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Loader2, Lock } from 'lucide-react';

// Módulos opcionales de la empresa activa (los activa el ROOT; ver lib/modulos.ts).
// Las APIs igual lo validan; esto es para mostrar un aviso en vez de errores.

export type Modulo = 'costos' | 'maquinaria';

const CAMPO: Record<Modulo, 'moduloCostos' | 'moduloMaquinaria'> = {
  costos: 'moduloCostos',
  maquinaria: 'moduloMaquinaria',
};

const NOMBRE: Record<Modulo, string> = {
  costos: 'costos y listas de proveedores',
  maquinaria: 'maquinaria y repuestos',
};

type EstadoModulo = { cargando: boolean; activo: boolean; esDueno: boolean; empresaId: string | null };

/** Estado de uno o varios módulos: `activo` es true solo si la empresa tiene todos los pedidos. */
export function useModulo(modulo: Modulo | Modulo[]): EstadoModulo {
  const clave = ([] as Modulo[]).concat(modulo).join(',');
  const [estado, setEstado] = useState<EstadoModulo>({ cargando: true, activo: false, esDueno: false, empresaId: null });

  useEffect(() => {
    const modulos = clave.split(',') as Modulo[];
    fetch('/api/auth/session')
      .then((r) => r.json())
      .then((d) =>
        setEstado({
          cargando: false,
          activo: modulos.every((m) => !!d?.user?.empresa?.[CAMPO[m]]),
          esDueno: d?.user?.rol === 'OWNER',
          empresaId: d?.user?.empresa?.id ?? null,
        })
      )
      .catch(() => setEstado({ cargando: false, activo: false, esDueno: false, empresaId: null }));
  }, [clave]);

  return estado;
}

export function ModuloInactivo({ modulo }: { modulo: Modulo | Modulo[] }) {
  const modulos = ([] as Modulo[]).concat(modulo);
  const texto =
    modulos.length === 1
      ? `El módulo de ${NOMBRE[modulos[0]]} no está activo para tu comercio.`
      : `Esta pantalla necesita los módulos de ${modulos.map((m) => NOMBRE[m]).join(' y de ')}, y no están todos activos para tu comercio.`;
  return (
    <div className="card" style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
      <Lock size={32} style={{ color: 'var(--text-muted)', marginBottom: '0.75rem' }} />
      <h3 style={{ marginBottom: '0.5rem' }}>Módulo no habilitado</h3>
      <p style={{ color: 'var(--text-muted)', marginBottom: '1rem' }}>{texto}</p>
      <Link href="/dashboard" className="btn btn-secondary">
        Volver al panel
      </Link>
    </div>
  );
}

/** Muestra `children` solo si la empresa tiene el módulo; si no, el aviso "Módulo no habilitado". */
export function RequiereModulo({ modulo, children }: { modulo: Modulo | Modulo[]; children: ReactNode }) {
  const estado = useModulo(modulo);
  if (estado.cargando) return <div style={{ padding: '2rem', textAlign: 'center' }}><Loader2 className="spin" /></div>;
  if (!estado.activo) return <ModuloInactivo modulo={modulo} />;
  return <>{children}</>;
}
