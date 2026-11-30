-- Servicio técnico con cinco estados: Pendiente, Aceptado, Terminado, No aceptado y Cancelado.
-- "Entregado" deja de ser un estado y pasa a ser una marca (entregadoAt) de la orden terminada.
ALTER TABLE "OrdenServicio" ADD COLUMN "entregadoAt" TIMESTAMP(3);
ALTER TABLE "OrdenServicio" ALTER COLUMN "estado" SET DEFAULT 'PENDIENTE';

UPDATE "OrdenServicio" SET "entregadoAt" = "updatedAt" WHERE "estado" = 'ENTREGADO';
UPDATE "OrdenServicio" SET "estado" = 'PENDIENTE' WHERE "estado" IN ('RECIBIDO', 'COTIZADO');
UPDATE "OrdenServicio" SET "estado" = 'ACEPTADO' WHERE "estado" IN ('EN_REPARACION', 'EN_ESPERA');
UPDATE "OrdenServicio" SET "estado" = 'TERMINADO' WHERE "estado" IN ('LISTO', 'ENTREGADO', 'SIN_REPARACION');

-- El historial de cada orden usa los mismos nombres
UPDATE "OrdenServicioEvento" SET "estadoNuevo" = 'PENDIENTE' WHERE "estadoNuevo" IN ('RECIBIDO', 'COTIZADO');
UPDATE "OrdenServicioEvento" SET "estadoNuevo" = 'ACEPTADO' WHERE "estadoNuevo" IN ('EN_REPARACION', 'EN_ESPERA');
UPDATE "OrdenServicioEvento" SET "estadoNuevo" = 'TERMINADO' WHERE "estadoNuevo" IN ('LISTO', 'ENTREGADO', 'SIN_REPARACION');
UPDATE "OrdenServicioEvento" SET "estadoAnterior" = 'PENDIENTE' WHERE "estadoAnterior" IN ('RECIBIDO', 'COTIZADO');
UPDATE "OrdenServicioEvento" SET "estadoAnterior" = 'ACEPTADO' WHERE "estadoAnterior" IN ('EN_REPARACION', 'EN_ESPERA');
UPDATE "OrdenServicioEvento" SET "estadoAnterior" = 'TERMINADO' WHERE "estadoAnterior" IN ('LISTO', 'ENTREGADO', 'SIN_REPARACION');
