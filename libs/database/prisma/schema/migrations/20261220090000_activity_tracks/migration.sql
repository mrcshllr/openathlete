-- The simplified line of each activity, for the heatmap. Part of
-- 20261219100000_activity_tiles since, kept for the databases that ran that
-- one before it held the column.

-- AlterTable
ALTER TABLE "activity_tiles" ADD COLUMN IF NOT EXISTS "track" TEXT;
