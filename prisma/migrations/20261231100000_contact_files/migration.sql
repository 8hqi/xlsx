-- CreateTable
CREATE TABLE "contact_files" (
    "id" TEXT NOT NULL,
    "message_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "bytes" BYTEA NOT NULL,

    CONSTRAINT "contact_files_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "contact_files_message_id_idx" ON "contact_files"("message_id");

-- AddForeignKey
ALTER TABLE "contact_files" ADD CONSTRAINT "contact_files_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "contact_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
