-- Despieces por modelo de máquina (módulo "Maquinaria y repuestos"). Tablas nuevas: no cambia nada de lo existente.
-- CreateTable
CREATE TABLE "Despiece" (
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

-- CreateTable
CREATE TABLE "DespieceItem" (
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

-- CreateIndex
CREATE INDEX "Despiece_empresaId_idx" ON "Despiece"("empresaId");

-- CreateIndex
CREATE UNIQUE INDEX "Despiece_empresaId_marca_modelo_key" ON "Despiece"("empresaId", "marca", "modelo");

-- CreateIndex
CREATE INDEX "DespieceItem_despieceId_orden_idx" ON "DespieceItem"("despieceId", "orden");

-- CreateIndex
CREATE INDEX "DespieceItem_productoId_idx" ON "DespieceItem"("productoId");

-- AddForeignKey
ALTER TABLE "Despiece" ADD CONSTRAINT "Despiece_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Despiece" ADD CONSTRAINT "Despiece_productoId_fkey" FOREIGN KEY ("productoId") REFERENCES "Producto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DespieceItem" ADD CONSTRAINT "DespieceItem_despieceId_fkey" FOREIGN KEY ("despieceId") REFERENCES "Despiece"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DespieceItem" ADD CONSTRAINT "DespieceItem_productoId_fkey" FOREIGN KEY ("productoId") REFERENCES "Producto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

