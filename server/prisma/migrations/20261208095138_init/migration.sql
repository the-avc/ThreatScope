-- CreateTable
CREATE TABLE "IngestionRun" (
    "id" SERIAL NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL,
    "errorSummary" TEXT,

    CONSTRAINT "IngestionRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DatasetSnapshot" (
    "id" SERIAL NOT NULL,
    "runId" INTEGER NOT NULL,
    "datasetKey" TEXT NOT NULL,
    "dateRange" TEXT NOT NULL,
    "layer" TEXT NOT NULL,
    "dateStart" TIMESTAMP(3) NOT NULL,
    "dateEnd" TIMESTAMP(3) NOT NULL,
    "lastUpdated" TIMESTAMP(3) NOT NULL,
    "normalization" TEXT NOT NULL,
    "units" JSONB NOT NULL,
    "confidenceInfo" JSONB,
    "payload" JSONB NOT NULL,
    "contentHash" TEXT NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DatasetSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PairObservation" (
    "id" SERIAL NOT NULL,
    "snapshotId" INTEGER NOT NULL,
    "rank" INTEGER NOT NULL,
    "originCode" TEXT NOT NULL,
    "originName" TEXT NOT NULL,
    "targetCode" TEXT NOT NULL,
    "targetName" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "PairObservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocationObservation" (
    "id" SERIAL NOT NULL,
    "snapshotId" INTEGER NOT NULL,
    "role" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "LocationObservation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DatasetSnapshot_datasetKey_dateRange_fetchedAt_idx" ON "DatasetSnapshot"("datasetKey", "dateRange", "fetchedAt");

-- CreateIndex
CREATE UNIQUE INDEX "DatasetSnapshot_datasetKey_contentHash_key" ON "DatasetSnapshot"("datasetKey", "contentHash");

-- CreateIndex
CREATE INDEX "PairObservation_snapshotId_idx" ON "PairObservation"("snapshotId");

-- CreateIndex
CREATE INDEX "LocationObservation_snapshotId_idx" ON "LocationObservation"("snapshotId");

-- AddForeignKey
ALTER TABLE "DatasetSnapshot" ADD CONSTRAINT "DatasetSnapshot_runId_fkey" FOREIGN KEY ("runId") REFERENCES "IngestionRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PairObservation" ADD CONSTRAINT "PairObservation_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "DatasetSnapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocationObservation" ADD CONSTRAINT "LocationObservation_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "DatasetSnapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Supabase lets anyone with the project's public key read tables through its REST API.
-- We don't use that API, so turn on Row Level Security (with no rules) to block it.
-- Our server is not affected: it connects as the database owner.
ALTER TABLE "IngestionRun" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DatasetSnapshot" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PairObservation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LocationObservation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS "_prisma_migrations" ENABLE ROW LEVEL SECURITY;
