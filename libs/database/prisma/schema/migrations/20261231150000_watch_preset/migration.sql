-- CreateTable
CREATE TABLE "watch_preset" (
    "watch_preset_id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "pages" JSONB NOT NULL,
    "athlete_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "watch_preset_pkey" PRIMARY KEY ("watch_preset_id")
);

-- CreateIndex
CREATE INDEX "watch_preset_athlete_id_idx" ON "watch_preset"("athlete_id");

-- AddForeignKey
ALTER TABLE "watch_preset" ADD CONSTRAINT "watch_preset_athlete_id_fkey" FOREIGN KEY ("athlete_id") REFERENCES "athlete"("athlete_id") ON DELETE CASCADE ON UPDATE CASCADE;
