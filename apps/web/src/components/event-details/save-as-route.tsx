import { m } from '@/paraglide/messages';
import { MapPinned } from 'lucide-react';

import { ActivityEvent } from '@openathlete/shared';

import { Button } from '../ui/button';
import { useSaveAsRoute } from './use-save-as-route';

export function SaveAsRouteButton({ event }: { event: ActivityEvent }) {
  const route = useSaveAsRoute(event);
  if (!route) return null;
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      aria-label={m.routes_from_activity()}
      title={m.routes_from_activity()}
      disabled={route.saving}
      onClick={() => void route.run()}
      data-activity-route
    >
      <MapPinned className="size-4" />
    </Button>
  );
}
