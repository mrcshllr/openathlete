-- The course of a race and what its pacing plan is reckoned from
CREATE TABLE "race_course" (
    "race_course_id" SERIAL NOT NULL,
    "distance" DOUBLE PRECISION NOT NULL,
    "climb" DOUBLE PRECISION NOT NULL,
    "descent" DOUBLE PRECISION NOT NULL,
    "profile" JSONB NOT NULL,
    "waypoints" JSONB NOT NULL DEFAULT '[]',
    "target_seconds" INTEGER,
    "fade" DOUBLE PRECISION,
    "event_competition_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "race_course_pkey" PRIMARY KEY ("race_course_id")
);

CREATE UNIQUE INDEX "race_course_event_competition_id_key" ON "race_course"("event_competition_id");

ALTER TABLE "race_course" ADD CONSTRAINT "race_course_event_competition_id_fkey" FOREIGN KEY ("event_competition_id") REFERENCES "event_competition"("event_competition_id") ON DELETE CASCADE ON UPDATE CASCADE;
