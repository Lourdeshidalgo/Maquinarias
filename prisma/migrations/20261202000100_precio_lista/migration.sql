-- Precio de lista del producto (tarjeta, transferencia, cuenta corriente). El precio de venta de
-- siempre es el de efectivo. Vacío = un solo precio, como hasta ahora.
ALTER TABLE "Producto" ADD COLUMN "precioLista" DECIMAL(14,2);
