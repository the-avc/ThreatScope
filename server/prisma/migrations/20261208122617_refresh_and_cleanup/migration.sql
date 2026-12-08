-- DropForeignKey
ALTER TABLE "LocationObservation" DROP CONSTRAINT "LocationObservation_snapshotId_fkey";

-- DropForeignKey
ALTER TABLE "PairObservation" DROP CONSTRAINT "PairObservation_snapshotId_fkey";

-- AlterTable
ALTER TABLE "IngestionRun" ADD COLUMN     "trigger" TEXT NOT NULL DEFAULT 'manual';

-- AddForeignKey
ALTER TABLE "PairObservation" ADD CONSTRAINT "PairObservation_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "DatasetSnapshot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocationObservation" ADD CONSTRAINT "LocationObservation_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "DatasetSnapshot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
