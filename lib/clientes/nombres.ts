// Nombres y documentos de clientes: funciones sin base de datos (se usan en la búsqueda y al dar de alta).

export const CON_ACENTO = 'áàäâãéèëêíìïîóòöôõúùüûñç';
export const SIN_ACENTO = 'aaaaaeeeeiiiiooooouuuunc';

/** Minúsculas y sin acentos (igual que lo que hace la base con translate). */
export function normalizar(s: string) {
  let r = s.toLowerCase();
  for (let i = 0; i < CON_ACENTO.length; i++) r = r.split(CON_ACENTO[i]).join(SIN_ACENTO[i]);
  return r;
}

/** Parte lo que se escribió en palabras (separa por espacios, comas y punto y coma). */
export function palabrasDeBusqueda(texto: string) {
  return [...new Set(normalizar(texto).split(/[\s,;]+/).filter(Boolean))].slice(0, 8);
}

/** Mismo nombre con las palabras en cualquier orden ("Pérez Juan" = "juan perez"). */
export function mismoNombre(a: string, b: string) {
  const ordenar = (s: string) => palabrasDeBusqueda(s.replace(/[.]/g, ' ')).sort().join(' ');
  return ordenar(a) === ordenar(b);
}

/** DNI dentro de un CUIT: 20-12345678-9 → 12345678 (sin ceros adelante). */
export function dniDeCuit(cuit: string) {
  return cuit.length === 11 && /^(20|23|24|27)/.test(cuit) ? cuit.slice(2, 10).replace(/^0+/, '') : null;
}

