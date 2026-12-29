import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { m } from '@/paraglide/messages';
import { Check } from 'lucide-react';

import {
  WATCH_FIELDS,
  WATCH_FIELD_CATEGORIES,
  WatchField,
  WatchFieldCategory,
  isGraphicWatchField,
} from '@openathlete/shared';

import { WatchGraphic } from './watch-graphic';
import {
  WATCH_CATEGORY_LABELS,
  watchFieldExplanation,
  watchFieldLabel,
} from './watch-labels';

const fieldsOf = (category: WatchFieldCategory) =>
  (Object.keys(WATCH_FIELDS) as WatchField[]).filter((field) =>
    (WATCH_FIELDS[field] as readonly WatchFieldCategory[]).includes(category),
  );

/** All fields by group; a field of several groups is listed in each */
export function WatchFieldDialog({
  selected,
  withGraphics = true,
  onPick,
  onClose,
}: {
  selected: string | null;
  /** Off for the map and the interval page, which have no room for them */
  withGraphics?: boolean;
  onPick: (field: WatchField) => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={selected !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent mobileFullscreen aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{m.watch_field_choose()}</DialogTitle>
        </DialogHeader>
        <Command className="h-auto bg-transparent">
          <CommandInput placeholder={m.watch_field_search()} />
          <CommandList className="max-h-[60vh] max-md:max-h-none">
            <CommandEmpty>{m.watch_field_none()}</CommandEmpty>
            {WATCH_FIELD_CATEGORIES.filter(
              (category) => withGraphics || category !== 'graphic',
            ).map((category) => {
              const group = WATCH_CATEGORY_LABELS[category]();
              return (
                <CommandGroup key={category} heading={group}>
                  {fieldsOf(category)
                    .filter(
                      (field) => withGraphics || !isGraphicWatchField(field),
                    )
                    .map((field) => (
                      <CommandItem
                        key={field}
                        // Unique per group, and found by the group's name too
                        value={`${group} ${watchFieldLabel(field)} ${field}`}
                        onSelect={() => onPick(field)}
                        className="min-h-9 max-md:min-h-11"
                      >
                        {isGraphicWatchField(field) && (
                          // size-: the list shrinks every other svg to an icon
                          <span className="h-15 w-28 shrink-0 rounded-lg bg-black p-1.5">
                            <WatchGraphic field={field} className="size-full" />
                          </span>
                        )}
                        <span className="flex-1">
                          {watchFieldLabel(field)}
                          {watchFieldExplanation(field) && (
                            <span className="block text-xs text-muted-foreground">
                              {watchFieldExplanation(field)}
                            </span>
                          )}
                        </span>
                        {field === selected && <Check className="size-4" />}
                      </CommandItem>
                    ))}
                </CommandGroup>
              );
            })}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
