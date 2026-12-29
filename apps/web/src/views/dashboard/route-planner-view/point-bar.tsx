import { Button } from '@/components/ui/button';
import { m } from '@/paraglide/messages';
import { Flag, Trash2, X } from 'lucide-react';

/**
 * What can be done with the point tapped on the map, on the map itself: on a
 * phone the list is below it, and a long press would get in the way of
 * dragging the point.
 */
export function PointBar({
  label,
  waypoint,
  onWaypoint,
  onRemove,
  onClose,
}: {
  label: string;
  /** Null for the start, which cannot be one */
  waypoint: boolean | null;
  onWaypoint: (waypoint: boolean) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      data-route-point-bar
      className="flex w-fit max-w-full items-center gap-1 rounded-lg border bg-background/95 p-1 text-sm md:pl-3 shadow-md"
    >
      <span className="mr-2 min-w-0 truncate font-medium max-md:hidden">
        {label}
      </span>
      {waypoint !== null && (
        <Button
          variant={waypoint ? 'secondary' : 'default'}
          size="sm"
          className="max-md:h-11"
          onClick={() => onWaypoint(!waypoint)}
        >
          <Flag className="size-4" />
          {waypoint
            ? m.route_planner_make_planning_point()
            : m.route_planner_make_waypoint()}
        </Button>
      )}
      <Button
        variant="ghost"
        size="icon"
        className="shrink-0 text-destructive max-md:size-11"
        aria-label={m.route_planner_remove_point()}
        title={m.route_planner_remove_point()}
        onClick={onRemove}
      >
        <Trash2 className="size-4" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="shrink-0 max-md:size-11"
        aria-label={m.ui_close()}
        title={m.ui_close()}
        onClick={onClose}
      >
        <X className="size-4" />
      </Button>
    </div>
  );
}
