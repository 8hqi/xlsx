-- AlterTable
ALTER TABLE "mappings" ADD COLUMN     "share_token" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "mappings_share_token_key" ON "mappings"("share_token");
