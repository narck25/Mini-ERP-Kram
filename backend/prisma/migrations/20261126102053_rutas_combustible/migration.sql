-- CreateEnum
CREATE TYPE "TipoTraslado" AS ENUM ('LOCAL', 'FORANEO');

-- CreateEnum
CREATE TYPE "RouteRequestStatus" AS ENUM ('PENDIENTE', 'AUTORIZADO_OPERACION', 'RECHAZADO_OPERACION', 'AUTORIZADO_FINANZAS', 'RECHAZADO_FINANZAS', 'CERRADO', 'CANCELADO');

-- CreateEnum
CREATE TYPE "RouteEvidenceTipo" AS ENUM ('BITACORA_VISITA', 'EVIDENCIA_FOTO_UBICACION', 'FACTURA_SAT');

-- AlterEnum
ALTER TYPE "ModuleType" ADD VALUE 'RUTAS_COMBUSTIBLE';

-- CreateTable
CREATE TABLE "route_requests" (
    "id" TEXT NOT NULL,
    "folio" SERIAL NOT NULL,
    "solicitanteId" TEXT NOT NULL,
    "fechaSolicitud" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "periodoInicio" TIMESTAMP(3) NOT NULL,
    "periodoFin" TIMESTAMP(3) NOT NULL,
    "tipoTraslado" "TipoTraslado" NOT NULL,
    "estatus" "RouteRequestStatus" NOT NULL DEFAULT 'PENDIENTE',
    "marcaModeloVehiculo" TEXT,
    "placas" TEXT,
    "odometroInicial" DOUBLE PRECISION,
    "odometroFinal" DOUBLE PRECISION,
    "autorizadoOperacionPorId" TEXT,
    "fechaAutorizacionOperacion" TIMESTAMP(3),
    "comentarioOperacion" TEXT,
    "autorizadoFinanzasPorId" TEXT,
    "fechaAutorizacionFinanzas" TIMESTAMP(3),
    "comentarioFinanzas" TEXT,
    "litrosAsignados" DOUBLE PRECISION,
    "montoAutorizado" DOUBLE PRECISION,
    "estadoDestino" TEXT,
    "casetasEstimadas" DOUBLE PRECISION,
    "viaticosSolicitados" DOUBLE PRECISION,
    "combustibleForaneo" DOUBLE PRECISION,
    "desviacionJustificacion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "route_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "route_stops" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL,
    "origen" TEXT NOT NULL,
    "destino" TEXT NOT NULL,
    "motivo" TEXT NOT NULL,
    "kmEstimados" DOUBLE PRECISION NOT NULL,
    "kmReales" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "route_stops_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "route_evidences" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "tipo" "RouteEvidenceTipo" NOT NULL,
    "archivoUrl" TEXT NOT NULL,
    "nombreArchivo" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL DEFAULT 'application/octet-stream',
    "sizeBytes" INTEGER,
    "uploadedById" TEXT,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "route_evidences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "route_requests_estatus_fechaSolicitud_idx" ON "route_requests"("estatus", "fechaSolicitud");

-- CreateIndex
CREATE INDEX "route_requests_solicitanteId_idx" ON "route_requests"("solicitanteId");

-- CreateIndex
CREATE INDEX "route_stops_requestId_idx" ON "route_stops"("requestId");

-- CreateIndex
CREATE INDEX "route_evidences_requestId_idx" ON "route_evidences"("requestId");

-- AddForeignKey
ALTER TABLE "route_requests" ADD CONSTRAINT "route_requests_solicitanteId_fkey" FOREIGN KEY ("solicitanteId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_requests" ADD CONSTRAINT "route_requests_autorizadoOperacionPorId_fkey" FOREIGN KEY ("autorizadoOperacionPorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_requests" ADD CONSTRAINT "route_requests_autorizadoFinanzasPorId_fkey" FOREIGN KEY ("autorizadoFinanzasPorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_stops" ADD CONSTRAINT "route_stops_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "route_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_evidences" ADD CONSTRAINT "route_evidences_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "route_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
