import { Prisma } from '@openathlete/database';

/** Keeps the records `r` that no exclusion covers */
export const notExcludedRecord = Prisma.sql`NOT EXISTS (
  SELECT 1 FROM record_exclusion x
  WHERE x.event_activity_id = r.event_activity_id
    AND (x.type IS NULL OR (x.type = r.type AND (
      (x.distance IS NULL AND x.duration IS NULL)
      OR x.distance = r.distance OR x.duration = r.duration))))`;
