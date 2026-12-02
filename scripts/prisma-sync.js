/* eslint-disable no-console */
/**
 * Sincroniza el esquema de Prisma con la base de datos antes de compilar.
 *
 * Si la base no responde, reintenta (Neon puede tardar unos segundos en despertar) y,
 * si sigue sin poder, CORTA el build. Así Vercel deja andando la versión anterior en vez
 * de publicar código nuevo contra una base sin sus columnas (las pantallas fallarían).
 *
 * Para compilar sin base a propósito (por ejemplo, en una máquina sin acceso):
 *   SKIP_DB_SYNC=1 npm run build
 */
const { execSync } = require('child_process');

const INTENTOS = 3;
const ESPERAS_MS = [5_000, 15_000]; // antes del 2º y del 3º intento

const dormir = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

if (process.env.SKIP_DB_SYNC === '1') {
  console.warn('[prisma-sync] SKIP_DB_SYNC=1: NO se sincroniza la base. Asegurate de que el esquema ya esté al día.');
  process.exit(0);
}

for (let intento = 1; intento <= INTENTOS; intento++) {
  try {
    console.log(`[prisma-sync] Sincronizando esquema con la base de datos (intento ${intento} de ${INTENTOS})...`);
    execSync('prisma db push --skip-generate --accept-data-loss', { stdio: 'inherit', env: process.env });
    console.log('[prisma-sync] Base de datos sincronizada correctamente.');
    process.exit(0);
  } catch (err) {
    console.error(`[prisma-sync] Falló el intento ${intento}: ${err.message || err}`);
    if (intento < INTENTOS) {
      const espera = ESPERAS_MS[intento - 1];
      console.log(`[prisma-sync] Reintentando en ${espera / 1000} s...`);
      dormir(espera);
    }
  }
}

console.error('');
console.error('[prisma-sync] No se pudo sincronizar la base de datos: se CORTA el build.');
console.error('[prisma-sync] Queda publicada la versión anterior. Revisá que la base responda y volvé a desplegar.');
process.exit(1);
