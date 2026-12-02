-- Pone la base de producción (Neon) al día con lo publicado de "feature/maquinaria".
-- El deploy no pudo conectarse a la base (P1001) y publicó sin sincronizar el esquema.
--
-- Es seguro correrlo más de una vez: todo es "si no existe". No borra ni cambia datos,
-- salvo los nombres de los estados viejos de servicio técnico (pasan a los cinco de ahora).
-- Correrlo entero en Neon → SQL Editor, en la base de producción.

BEGIN;

-- Módulo "Maquinaria y repuestos" por empresa (todas arrancan apagadas)
ALTER TABLE "Empresa" ADD COLUMN IF NOT EXISTS "moduloMaquinaria" BOOLEAN NOT NULL DEFAULT false;

-- Precio de lista del producto (vacío = un solo precio, como hasta ahora)
ALTER TABLE "Producto" ADD COLUMN IF NOT EXISTS "precioLista" DECIMAL(14,2);

-- Variantes de repuestos
ALTER TABLE "Producto" ADD COLUMN IF NOT EXISTS "grupoId" TEXT;
ALTER TABLE "Producto" ADD COLUMN IF NOT EXISTS "varianteTipo" TEXT;
CREATE TABLE IF NOT EXISTS "RepuestoGrupo" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "categoria" TEXT,
    "imagenUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RepuestoGrupo_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "RepuestoGrupo_empresaId_idx" ON "RepuestoGrupo"("empresaId");
CREATE INDEX IF NOT EXISTS "Producto_empresaId_grupoId_idx" ON "Producto"("empresaId", "grupoId");

-- Movimientos de stock
CREATE TABLE IF NOT EXISTS "MovimientoStock" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "productoId" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuarioId" TEXT,
    "tipo" TEXT NOT NULL,
    "cantidad" DECIMAL(10,3) NOT NULL,
    "stockResultante" DECIMAL(10,3) NOT NULL,
    "ventaId" TEXT,
    "ordenServicioId" TEXT,
    "importacionId" TEXT,
    "detalle" TEXT,
    CONSTRAINT "MovimientoStock_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MovimientoStock_empresaId_productoId_fecha_idx" ON "MovimientoStock"("empresaId", "productoId", "fecha");

-- Servicio técnico: repuestos "a pedir" y marca de entregada
ALTER TABLE "OrdenServicioItem" ADD COLUMN IF NOT EXISTS "aPedir" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "OrdenServicio" ADD COLUMN IF NOT EXISTS "entregadoAt" TIMESTAMP(3);
ALTER TABLE "OrdenServicio" ALTER COLUMN "estado" SET DEFAULT 'PENDIENTE';

-- Despieces
CREATE TABLE IF NOT EXISTS "Despiece" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "marca" TEXT NOT NULL,
    "modelo" TEXT NOT NULL,
    "productoId" TEXT,
    "imagenUrl" TEXT,
    "notas" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Despiece_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "DespieceItem" (
    "id" TEXT NOT NULL,
    "despieceId" TEXT NOT NULL,
    "posicion" TEXT,
    "productoId" TEXT,
    "descripcion" TEXT NOT NULL,
    "cantidad" DECIMAL(10,3) NOT NULL DEFAULT 1,
    "nota" TEXT,
    "orden" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "DespieceItem_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "Despiece_empresaId_idx" ON "Despiece"("empresaId");
CREATE UNIQUE INDEX IF NOT EXISTS "Despiece_empresaId_marca_modelo_key" ON "Despiece"("empresaId", "marca", "modelo");
CREATE INDEX IF NOT EXISTS "DespieceItem_despieceId_orden_idx" ON "DespieceItem"("despieceId", "orden");
CREATE INDEX IF NOT EXISTS "DespieceItem_productoId_idx" ON "DespieceItem"("productoId");

-- Claves foráneas (solo las que falten)
DO $$
DECLARE
  fk RECORD;
BEGIN
  FOR fk IN SELECT * FROM (VALUES
    ('MovimientoStock', 'MovimientoStock_empresaId_fkey', 'FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE'),
    ('MovimientoStock', 'MovimientoStock_productoId_fkey', 'FOREIGN KEY ("productoId") REFERENCES "Producto"("id") ON DELETE CASCADE ON UPDATE CASCADE'),
    ('MovimientoStock', 'MovimientoStock_usuarioId_fkey', 'FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE'),
    ('Producto', 'Producto_grupoId_fkey', 'FOREIGN KEY ("grupoId") REFERENCES "RepuestoGrupo"("id") ON DELETE SET NULL ON UPDATE CASCADE'),
    ('RepuestoGrupo', 'RepuestoGrupo_empresaId_fkey', 'FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE'),
    ('Despiece', 'Despiece_empresaId_fkey', 'FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE'),
    ('Despiece', 'Despiece_productoId_fkey', 'FOREIGN KEY ("productoId") REFERENCES "Producto"("id") ON DELETE SET NULL ON UPDATE CASCADE'),
    ('DespieceItem', 'DespieceItem_despieceId_fkey', 'FOREIGN KEY ("despieceId") REFERENCES "Despiece"("id") ON DELETE CASCADE ON UPDATE CASCADE'),
    ('DespieceItem', 'DespieceItem_productoId_fkey', 'FOREIGN KEY ("productoId") REFERENCES "Producto"("id") ON DELETE SET NULL ON UPDATE CASCADE')
  ) AS t(tabla, nombre, definicion)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = fk.nombre) THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I %s', fk.tabla, fk.nombre, fk.definicion);
    END IF;
  END LOOP;
END $$;

-- Estados de servicio técnico: los de antes pasan a los cinco de ahora (si ya se hizo, no cambia nada)
UPDATE "OrdenServicio" SET "entregadoAt" = "updatedAt" WHERE "estado" = 'ENTREGADO' AND "entregadoAt" IS NULL;
UPDATE "OrdenServicio" SET "estado" = 'PENDIENTE' WHERE "estado" IN ('RECIBIDO', 'COTIZADO');
UPDATE "OrdenServicio" SET "estado" = 'ACEPTADO' WHERE "estado" IN ('EN_REPARACION', 'EN_ESPERA');
UPDATE "OrdenServicio" SET "estado" = 'TERMINADO' WHERE "estado" IN ('LISTO', 'ENTREGADO', 'SIN_REPARACION');
UPDATE "OrdenServicioEvento" SET "estadoNuevo" = 'PENDIENTE' WHERE "estadoNuevo" IN ('RECIBIDO', 'COTIZADO');
UPDATE "OrdenServicioEvento" SET "estadoNuevo" = 'ACEPTADO' WHERE "estadoNuevo" IN ('EN_REPARACION', 'EN_ESPERA');
UPDATE "OrdenServicioEvento" SET "estadoNuevo" = 'TERMINADO' WHERE "estadoNuevo" IN ('LISTO', 'ENTREGADO', 'SIN_REPARACION');
UPDATE "OrdenServicioEvento" SET "estadoAnterior" = 'PENDIENTE' WHERE "estadoAnterior" IN ('RECIBIDO', 'COTIZADO');
UPDATE "OrdenServicioEvento" SET "estadoAnterior" = 'ACEPTADO' WHERE "estadoAnterior" IN ('EN_REPARACION', 'EN_ESPERA');
UPDATE "OrdenServicioEvento" SET "estadoAnterior" = 'TERMINADO' WHERE "estadoAnterior" IN ('LISTO', 'ENTREGADO', 'SIN_REPARACION');

COMMIT;

-- Para comprobar después (tiene que devolver 1 fila con precioLista):
-- SELECT column_name FROM information_schema.columns WHERE table_name = 'Producto' AND column_name = 'precioLista';
