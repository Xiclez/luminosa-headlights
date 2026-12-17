-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "twilioAccountSid" TEXT,
ADD COLUMN     "twilioAuthEnc" TEXT,
ADD COLUMN     "twilioFrom" TEXT;
