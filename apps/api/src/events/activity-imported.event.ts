type ActivityImportedPayload = {
  eventActivityId: number;
  eventId: number;
  /** The workout was there already, from another source: no second push */
  replacesCopy?: boolean;
  bulkImport?: boolean; // Skip weather enrichment for bulk imports
};

export class ActivityImportedEvent {
  static readonly SLUG = 'activity.imported';

  constructor(public readonly payload: ActivityImportedPayload) {}
}
