-- Repuestos "a pedir al proveedor" en las órdenes de servicio: se presupuestan pero no descuentan stock.
-- AlterTable
ALTER TABLE "OrdenServicioItem" ADD COLUMN     "aPedir" BOOLEAN NOT NULL DEFAULT false;

