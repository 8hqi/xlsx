-- CreateTable
CREATE TABLE "ai_usage" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "input" INTEGER NOT NULL,
    "cache_read" INTEGER NOT NULL,
    "cache_write" INTEGER NOT NULL,
    "output" INTEGER NOT NULL,
    "price_input" DECIMAL(14,6),
    "price_cache_read" DECIMAL(14,6),
    "price_cache_write" DECIMAL(14,6),
    "price_output" DECIMAL(14,6),
    "price_read_at" TIMESTAMP(3),
    "cost" DECIMAL(20,12),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_usage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_prices" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "prices" JSONB NOT NULL,
    "read_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_prices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_usage_day_idx" ON "ai_usage"("day");

-- CreateIndex
CREATE INDEX "ai_usage_user_id_idx" ON "ai_usage"("user_id");

-- AddForeignKey
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

