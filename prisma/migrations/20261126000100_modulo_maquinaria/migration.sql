-- Módulo "Maquinaria y repuestos" (catálogo, repuestos y servicio técnico). Todas las empresas arrancan sin él; lo activa el ROOT.
ALTER TABLE "Empresa" ADD COLUMN "moduloMaquinaria" BOOLEAN NOT NULL DEFAULT false;
