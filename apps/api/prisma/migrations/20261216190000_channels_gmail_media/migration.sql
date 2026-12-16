-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "gmailAddress" TEXT,
ADD COLUMN     "gmailRefreshEnc" TEXT,
ADD COLUMN     "gmailState" TEXT NOT NULL DEFAULT 'disconnected';

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "channel" TEXT NOT NULL DEFAULT 'whatsapp';

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "channel" TEXT NOT NULL DEFAULT 'whatsapp';

-- CreateTable
CREATE TABLE "MediaItem" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ready',
    "file" TEXT NOT NULL,
    "poster" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "captionEn" TEXT NOT NULL DEFAULT '',
    "captionEs" TEXT NOT NULL DEFAULT '',
    "place" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MediaItem_tenantId_kind_sort_idx" ON "MediaItem"("tenantId", "kind", "sort");

-- AddForeignKey
ALTER TABLE "MediaItem" ADD CONSTRAINT "MediaItem_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Fog light add-on is $20 (was a $40 placeholder).
UPDATE "Service" SET "priceCents" = 2000 WHERE "key" = 'fog' AND "priceCents" = 4000;
