-- AlterTable
ALTER TABLE "users" ADD COLUMN     "confirmed_email" TEXT;

-- CreateTable
CREATE TABLE "automations" (
    "id" TEXT NOT NULL,
    "user_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "recipe" JSONB NOT NULL,
    "format" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "hour" INTEGER NOT NULL,
    "days" INTEGER[],
    "time_zone" TEXT NOT NULL,
    "access_type" TEXT NOT NULL,
    "secret" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "next_run_at" TIMESTAMP(3) NOT NULL,
    "lease_id" TEXT,
    "lease_until" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "last_run_at" TIMESTAMP(3),
    "last_rows" INTEGER,
    "last_error" TEXT,
    "last_detail" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "automations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "automations_user_id_idx" ON "automations"("user_id");

-- CreateIndex
CREATE INDEX "automations_status_next_run_at_idx" ON "automations"("status", "next_run_at");

-- AddForeignKey
ALTER TABLE "automations" ADD CONSTRAINT "automations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
