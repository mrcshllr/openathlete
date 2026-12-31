import { m } from '@/paraglide/messages';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';

import { AvalancheDialog } from './avalanche-dialog';
import { levelOf } from './avalanche-report';
import { oldText, timeText } from './avalanche-text';
import { DangerLevel } from './danger-level';
import type { Avalanche } from './use-avalanche';

/**
 * What the avalanche slopes on a map rest on, seen as long as they are: the
 * bulletin in the middle of the map, and in red that one is over.
 */
export function AvalancheNote({
  avalanche,
  isDrawn,
}: {
  avalanche: Avalanche;
  isDrawn: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const { here, inSight, isNear, isLoading, isUnreachable, isIncomplete } =
    avalanche;
  const state = here?.state;
  const warnings = [
    ...(state?.kind === 'old' ? [oldText(state.days)] : []),
    ...(state?.kind !== 'old' && inSight.some((r) => r.state.kind === 'old')
      ? [m.avalanche_old_in_sight()]
      : []),
  ];
  return (
    <div
      data-avalanche-note
      role="status"
      className="w-fit max-w-full overflow-hidden rounded-md border bg-background/95 text-sm shadow-md"
    >
      {!isNear ? (
        <p className="px-3 py-2">{m.avalanche_zoom_in()}</p>
      ) : (
        <>
          {warnings.map((warning) => (
            <p
              key={warning}
              className="bg-destructive px-3 py-2 font-semibold text-white"
            >
              {warning}
            </p>
          ))}
          {!isDrawn && (
            <p className="px-3 pt-2 font-medium text-destructive">
              {m.avalanche_not_drawn()}
            </p>
          )}
          {here && state ? (
            <button
              type="button"
              className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              onClick={() => setIsOpen(true)}
            >
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{here.name}</span>
                {state.kind === 'none' ? (
                  <span className="block font-medium text-destructive">
                    {m.avalanche_none_current()}
                  </span>
                ) : (
                  <span className="flex flex-wrap items-center gap-x-2">
                    <DangerLevel level={levelOf(state.bulletin)} />
                    {state.kind === 'valid' && (
                      <span className="text-muted-foreground">
                        {m.avalanche_valid_until({
                          time: timeText(state.bulletin.validTo),
                        })}
                      </span>
                    )}
                  </span>
                )}
              </span>
              <ChevronRight aria-hidden className="size-4 shrink-0" />
              <span className="sr-only">{m.avalanche_read()}</span>
            </button>
          ) : (
            <p className="px-3 py-2">
              {isUnreachable
                ? m.avalanche_unreachable()
                : isLoading
                  ? m.avalanche_loading()
                  : m.avalanche_none_here()}
            </p>
          )}
          {isIncomplete && !isUnreachable && (
            <p className="px-3 pb-2 text-destructive">
              {m.avalanche_incomplete()}
            </p>
          )}
        </>
      )}
      {here && (
        <AvalancheDialog
          open={isOpen}
          onOpenChange={setIsOpen}
          region={here}
          avalanche={avalanche}
        />
      )}
    </div>
  );
}
