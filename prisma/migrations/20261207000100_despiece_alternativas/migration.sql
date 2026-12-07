-- CreateTable
CREATE TABLE "DespieceAlternativa" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "productoId" TEXT NOT NULL,
    "orden" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "DespieceAlternativa_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DespieceAlternativa_itemId_productoId_key" ON "DespieceAlternativa"("itemId", "productoId");

-- CreateIndex
CREATE INDEX "DespieceAlternativa_productoId_idx" ON "DespieceAlternativa"("productoId");

-- AddForeignKey
ALTER TABLE "DespieceAlternativa" ADD CONSTRAINT "DespieceAlternativa_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "DespieceItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DespieceAlternativa" ADD CONSTRAINT "DespieceAlternativa_productoId_fkey" FOREIGN KEY ("productoId") REFERENCES "Producto"("id") ON DELETE CASCADE ON UPDATE CASCADE;
