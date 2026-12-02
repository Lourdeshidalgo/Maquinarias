-- Variantes de repuestos: un "madre" (RepuestoGrupo) agrupa productos que se guardan y venden por separado. Todo opcional: lo existente queda sin grupo.
-- AlterTable
ALTER TABLE "Producto" ADD COLUMN     "grupoId" TEXT,
ADD COLUMN     "varianteTipo" TEXT;

-- CreateTable
CREATE TABLE "RepuestoGrupo" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "categoria" TEXT,
    "imagenUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RepuestoGrupo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RepuestoGrupo_empresaId_idx" ON "RepuestoGrupo"("empresaId");

-- CreateIndex
CREATE INDEX "Producto_empresaId_grupoId_idx" ON "Producto"("empresaId", "grupoId");

-- AddForeignKey
ALTER TABLE "Producto" ADD CONSTRAINT "Producto_grupoId_fkey" FOREIGN KEY ("grupoId") REFERENCES "RepuestoGrupo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepuestoGrupo" ADD CONSTRAINT "RepuestoGrupo_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

