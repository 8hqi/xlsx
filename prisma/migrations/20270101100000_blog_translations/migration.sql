-- The versions of one article in other languages share a translation key (hreflang between them)
ALTER TABLE "posts" ADD COLUMN "translation_key" TEXT;

CREATE INDEX "posts_translation_key_idx" ON "posts"("translation_key");
