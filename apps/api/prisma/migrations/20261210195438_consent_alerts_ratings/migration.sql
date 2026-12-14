-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "alert" TEXT,
ADD COLUMN     "rating" INTEGER;

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "bodyEn" TEXT;

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "optInAt" TIMESTAMP(3),
ALTER COLUMN "marketingOptIn" SET DEFAULT false;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;

-- Consent: nobody was ever asked before this release, so nobody is opted in (demo data excepted).
UPDATE "Customer" SET "marketingOptIn" = false WHERE NOT ('demo' = ANY("tags"));
