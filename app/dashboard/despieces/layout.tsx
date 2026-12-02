'use client';

import type { ReactNode } from 'react';
import { RequiereModulo } from '@/components/modulos/useModulo';

// Solo para empresas con el módulo "Maquinaria y repuestos" (vale también para las subpantallas).
export default function Layout({ children }: { children: ReactNode }) {
  return <RequiereModulo modulo="maquinaria">{children}</RequiereModulo>;
}
