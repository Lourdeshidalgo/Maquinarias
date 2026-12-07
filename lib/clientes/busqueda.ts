import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { CON_ACENTO, SIN_ACENTO, palabrasDeBusqueda } from '@/lib/clientes/nombres';

export { mismoNombre, normalizar, palabrasDeBusqueda } from '@/lib/clientes/nombres';

// Búsqueda de clientes por palabras sueltas: "perez juan" encuentra a "Juan Pérez".
// Cada palabra tiene que aparecer en algún dato del cliente (nombre, localidad, email,
// notas), sin importar el orden, las mayúsculas ni los acentos. Los números buscan
// además en DNI/CUIT, teléfono y celular (sin puntos, guiones ni espacios) y en el N° de cliente.

const sinAcento = (col: Prisma.Sql) => Prisma.sql`translate(lower(coalesce(${col}, '')), ${CON_ACENTO}, ${SIN_ACENTO})`;
const soloDigitos = (col: Prisma.Sql) => Prisma.sql`regexp_replace(coalesce(${col}, ''), '\\D', '', 'g')`;
const comoLike = (s: string) => `%${s.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

function condicionPalabra(p: string) {
  const like = comoLike(p);
  const partes: Prisma.Sql[] = [
    Prisma.sql`${sinAcento(Prisma.sql`"razonSocial"`)} LIKE ${like}`,
    Prisma.sql`${sinAcento(Prisma.sql`"localidad"`)} LIKE ${like}`,
    Prisma.sql`${sinAcento(Prisma.sql`"email"`)} LIKE ${like}`,
    Prisma.sql`${sinAcento(Prisma.sql`"notas"`)} LIKE ${like}`,
  ];
  const digitos = p.replace(/\D/g, '');
  // Números de 3 o más cifras: documento y teléfonos aunque estén escritos con puntos o guiones
  if (digitos.length >= 3) {
    const d = comoLike(digitos);
    partes.push(
      Prisma.sql`"nroDoc" LIKE ${d}`,
      Prisma.sql`${soloDigitos(Prisma.sql`"telefono"`)} LIKE ${d}`,
      Prisma.sql`${soloDigitos(Prisma.sql`"celular"`)} LIKE ${d}`,
    );
  }
  if (/^\d{1,9}$/.test(p)) partes.push(Prisma.sql`"codigo" = ${parseInt(p, 10)}`);
  return Prisma.sql`(${Prisma.join(partes, ' OR ')})`;
}

/** Ids de los clientes que coinciden, en orden alfabético, y el total. */
export async function buscarClientes(empresaId: string, texto: string, pagina: { skip: number; take: number }) {
  const palabras = palabrasDeBusqueda(texto);
  const condiciones = [Prisma.sql`"empresaId" = ${empresaId}`, ...palabras.map(condicionPalabra)];
  const where = Prisma.join(condiciones, ' AND ');
  const [filas, cuenta] = await Promise.all([
    prisma.$queryRaw<{ id: string }[]>`SELECT id FROM "Cliente" WHERE ${where} ORDER BY "razonSocial" ASC, id ASC LIMIT ${pagina.take} OFFSET ${pagina.skip}`,
    prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM "Cliente" WHERE ${where}`,
  ]);
  return { ids: filas.map((f) => f.id), total: Number(cuenta[0]?.n ?? 0) };
}
