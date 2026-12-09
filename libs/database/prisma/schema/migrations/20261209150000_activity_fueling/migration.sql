-- What the athlete ate on a long outing, and whether the stomach held
ALTER TABLE "event_activity"
  ADD COLUMN "carbs_per_hour" INTEGER,
  ADD COLUMN "stomach_trouble" BOOLEAN;
