'use client';

import ListaCatalogoTipo from '@/components/maquinaria/ListaCatalogoTipo';

// Catálogo de repuestos: productos marcados como repuesto, con N° de parte,
// marca, modelos compatibles y ubicación. Se buscan por modelo (ej: "MS 180").
export default function RepuestosPage() {
  return <ListaCatalogoTipo tipo="repuestos" />;
}
