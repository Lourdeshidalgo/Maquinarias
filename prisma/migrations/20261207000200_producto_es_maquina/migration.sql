-- AlterTable
ALTER TABLE "Producto" ADD COLUMN "esMaquina" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "Producto_empresaId_esMaquina_idx" ON "Producto"("empresaId", "esMaquina");
