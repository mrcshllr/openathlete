-- CreateTable
CREATE TABLE "watch_sport_settings" (
    "sport" TEXT NOT NULL,
    "settings" JSONB NOT NULL,
    "changed_at" TIMESTAMP(3) NOT NULL,
    "athlete_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "watch_sport_settings_pkey" PRIMARY KEY ("athlete_id","sport")
);

-- AddForeignKey
ALTER TABLE "watch_sport_settings" ADD CONSTRAINT "watch_sport_settings_athlete_id_fkey" FOREIGN KEY ("athlete_id") REFERENCES "athlete"("athlete_id") ON DELETE CASCADE ON UPDATE CASCADE;
