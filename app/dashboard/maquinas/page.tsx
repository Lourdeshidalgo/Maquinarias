'use client';

import ListaCatalogoTipo from '@/components/maquinaria/ListaCatalogoTipo';

// Máquinas: productos marcados como máquina, con marca, modelo, características y ubicación,
// y el acceso a su despiece si tiene.
export default function MaquinasPage() {
  return <ListaCatalogoTipo tipo="maquinas" />;
}
