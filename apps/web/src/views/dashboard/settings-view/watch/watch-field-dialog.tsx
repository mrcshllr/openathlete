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
import { useMemo, useRef, useState } from 'react';

import {
  WATCH_FIELDS,
  WATCH_FIELD_CATEGORIES,
  WatchField,
  WatchFieldCategory,
  isGraphicWatchField,
} from '@openathlete/shared';

import { FaceStyle } from './watch-face-layout';
import { searchWatchFields } from './watch-field-search';
import {
  WATCH_CATEGORY_LABELS,
  watchFieldExplanation,
  watchFieldLabel,
} from './watch-labels';
import { WatchFieldPicture } from './watch-page-preview';

interface P {
  /** The fields of the page, and the one to change; none keeps it closed */
  fields: string[];
  slot: number | null;
  /** Off for the map and the interval page, which have no room for them */
  withGraphics?: boolean;
  style: FaceStyle;
  onPick: (field: WatchField) => void;
  onClose: () => void;
}

/** Chooses what a field of the watch shows */
export function WatchFieldDialog(props: P) {
  return (
    <Dialog
      open={props.slot !== null}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <DialogContent mobileFullscreen aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{m.watch_field_choose()}</DialogTitle>
        </DialogHeader>
        {props.slot !== null && <FieldList {...props} slot={props.slot} />}
      </DialogContent>
    </Dialog>
  );
}

/**
 * All fields by group, a field of several groups in each; or, once there is
 * something to search for, each field that fits once, the best first
 */
function FieldList({
  fields,
  slot,
  withGraphics = true,
  style,
  onPick,
}: P & { slot: number }) {
  const [query, setQuery] = useState('');
  const top = useRef<HTMLDivElement>(null);
  const offered = useMemo(
    () =>
      (Object.keys(WATCH_FIELDS) as WatchField[]).filter(
        (field) => withGraphics || !isGraphicWatchField(field),
      ),
    [withGraphics],
  );
  const found = useMemo(
    () => (query.trim() ? searchWatchFields(query, offered) : null),
    [query, offered],
  );
  const groups = WATCH_FIELD_CATEGORIES.map(
    (category) =>
      [
        category,
        offered.filter((field) =>
          (WATCH_FIELDS[field] as readonly WatchFieldCategory[]).includes(
            category,
          ),
        ),
      ] as const,
  ).filter(([, members]) => members.length > 0);

  const item = (field: WatchField, group: string, note?: string) => (
    <CommandItem
      key={field}
      // Unique per group
      value={`${group} ${field}`}
      onSelect={() => onPick(field)}
      className="min-h-9 max-md:min-h-11"
    >
      {isGraphicWatchField(field) && (
        // size-: the list shrinks every other svg to an icon
        <span className="h-17 w-28 shrink-0 rounded-lg bg-black p-1">
          <WatchFieldPicture
            field={field}
            fields={fields}
            slot={slot}
            style={style}
            className="size-full"
          />
        </span>
      )}
      <span className="flex-1">
        {watchFieldLabel(field)}
        {(watchFieldExplanation(field) ?? note) && (
          <span className="block text-xs text-muted-foreground">
            {watchFieldExplanation(field) ?? note}
          </span>
        )}
      </span>
      {field === fields[slot] && <Check className="size-4" />}
    </CommandItem>
  );

  return (
    // Its own search: cmdk's takes any letters in the right order for a hit
    <Command
      shouldFilter={false}
      className="h-auto overflow-visible bg-transparent"
    >
      <div ref={top} />
      <div className="sticky -top-4 z-10 bg-background max-md:pt-1">
        <CommandInput
          placeholder={m.watch_field_search()}
          value={query}
          onValueChange={(next) => {
            setQuery(next);
            // The best hit is the first, also after scrolling down the groups
            top.current?.scrollIntoView({ block: 'end' });
          }}
        />
      </div>
      <CommandList
        key={found ? 'found' : 'all'}
        className="max-h-[60vh] max-md:max-h-none"
      >
        <CommandEmpty>{m.watch_field_none()}</CommandEmpty>
        {found
          ? found.length > 0 && (
              <CommandGroup heading={m.watch_field_results()}>
                {found.map((field) =>
                  item(
                    field,
                    '',
                    (WATCH_FIELDS[field] as readonly WatchFieldCategory[])
                      .map((category) => WATCH_CATEGORY_LABELS[category]())
                      .join(' · '),
                  ),
                )}
              </CommandGroup>
            )
          : groups.map(([category, members]) => (
              <CommandGroup
                key={category}
                heading={WATCH_CATEGORY_LABELS[category]()}
              >
                {members.map((field) => item(field, category))}
              </CommandGroup>
            ))}
      </CommandList>
    </Command>
  );
}
