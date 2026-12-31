import {
  useSaveWatchSettingsMutation,
  useWatchSettingsQuery,
} from '@/api/watch';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { m } from '@/paraglide/messages';
import { arrayMove } from '@dnd-kit/sortable';
import { Ellipsis, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import {
  WATCH_MAX_FIELDS,
  WATCH_MAX_PAGES,
  WATCH_MAX_ROW_FIELDS,
  WATCH_ROW_HEIGHTS,
  WATCH_SPORTS,
  WatchPage,
  WatchRowHeight,
  WatchSport,
  defaultWatchSportSettings,
} from '@openathlete/shared';

import { SettingsPanel } from '../settings-section';
import { faceStyle } from './watch-face-layout';
import { WatchFieldSettings } from './watch-field-settings';
import { WATCH_SPORT_LABELS, watchFieldLabel } from './watch-labels';
import {
  addRow,
  moveRow,
  pageRows,
  removeRow,
  setRowCount,
  setRowHeight,
} from './watch-page-edit';
import { watchDataPage, watchPagePath } from './watch-page-path';
import { WatchPagePicture, WatchPagePreview } from './watch-page-preview';
import { SavePresetDialog, WatchPresets } from './watch-presets';
import { RangeProps } from './watch-ranges';
import { SwitchRow } from './watch-rows';
import { SortableCard, SortableList } from './watch-sortable';

/** The data pages in their order, or one of them to change */
export function PagesPage(props: RangeProps) {
  const [search] = useSearchParams();
  const number = watchDataPage(search);
  // The watch may have removed the page meanwhile
  return number && number <= props.settings.pages.length ? (
    <PageEditor key={number} {...props} index={number - 1} />
  ) : (
    <PageList {...props} />
  );
}

function PageList({ sport, settings, update }: RangeProps) {
  const { pages } = settings;
  const style = faceStyle(sport, settings);
  const [copying, setCopying] = useState<WatchPage | null>(null);
  const [saving, setSaving] = useState<number | null>(null);
  const isFull = pages.length >= WATCH_MAX_PAGES;
  const setPages = (next: WatchPage[]) => update({ pages: next });

  const remove = (index: number) => {
    setPages(pages.filter((_, i) => i !== index));
    toast.success(m.watch_page_removed(), {
      action: {
        label: m.calendar_link_undo(),
        onClick: () => setPages(pages),
      },
    });
  };

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <p className="px-1 text-sm text-muted-foreground">
          {m.watch_pages_order_hint()}
        </p>
        <SortableList
          count={pages.length}
          onMove={(from, to) => setPages(arrayMove(pages, from, to))}
        >
          {pages.map((page, index) => (
            <SortableCard
              key={index}
              index={index}
              label={m.watch_page_move({ number: index + 1 })}
              disabled={pages.length === 1}
            >
              <Link
                to={watchPagePath('pages', { sport, number: index + 1 })}
                data-watch-page={index + 1}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-3 outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <WatchPagePicture
                  page={page}
                  style={style}
                  className="w-16 shrink-0"
                />
                <span className="min-w-0">
                  <span className="block font-medium">
                    {m.watch_page_number({ number: index + 1 })}
                  </span>
                  <span className="line-clamp-3 text-sm text-muted-foreground">
                    {page.fields.map(watchFieldLabel).join(', ')}
                  </span>
                </span>
              </Link>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="mr-1 shrink-0"
                    aria-label={m.watch_page_menu({ number: index + 1 })}
                  >
                    <Ellipsis className="size-5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    disabled={isFull}
                    onSelect={() =>
                      setPages(
                        pages.flatMap((it, i) =>
                          i === index ? [it, it] : [it],
                        ),
                      )
                    }
                  >
                    {m.watch_page_duplicate()}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setCopying(page)}>
                    {m.watch_page_copy()}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setSaving(index)}>
                    {m.watch_preset_save()}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    disabled={pages.length === 1}
                    onSelect={() => remove(index)}
                  >
                    {m.watch_page_remove()}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </SortableCard>
          ))}
        </SortableList>
        {isFull ? (
          <p className="px-1 text-sm text-muted-foreground">
            {m.watch_preset_full({ count: WATCH_MAX_PAGES })}
          </p>
        ) : (
          <Button
            variant="outline"
            className="w-full border-dashed"
            onClick={() =>
              setPages([
                ...pages,
                { fields: ['time', 'distance', 'heartRate'] },
              ])
            }
          >
            <Plus className="size-4" />
            {m.watch_page_add()}
          </Button>
        )}
      </div>
      <SettingsPanel>
        <SwitchRow
          id="watch-route-profile"
          title={m.watch_route_profile()}
          description={m.watch_route_profile_description()}
          checked={settings.routeProfile ?? true}
          onChange={(routeProfile) => update({ routeProfile })}
        />
        <SwitchRow
          id="watch-weather-page"
          title={m.watch_weather_page()}
          description={m.watch_weather_page_description()}
          checked={settings.weatherPage ?? true}
          onChange={(weatherPage) => update({ weatherPage })}
        />
      </SettingsPanel>
      <WatchPresets
        sportName={WATCH_SPORT_LABELS[sport]()}
        pages={pages}
        style={style}
        onChange={setPages}
      />
      {saving !== null && (
        <SavePresetDialog
          name={`${WATCH_SPORT_LABELS[sport]()} ${m.watch_page_number({ number: saving + 1 })}`}
          pages={[pages[saving]]}
          onClose={() => setSaving(null)}
        />
      )}
      {copying && (
        <CopyDialog
          page={copying}
          sport={sport}
          onClose={() => setCopying(null)}
        />
      )}
    </div>
  );
}

/** Puts a page at the end of another sport's */
function CopyDialog({
  page,
  sport,
  onClose,
}: {
  page: WatchPage;
  sport: WatchSport;
  onClose: () => void;
}) {
  const { data } = useWatchSettingsQuery();
  const { mutate } = useSaveWatchSettingsMutation({
    onError: () => toast.error(m.watch_save_failed()),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{m.watch_page_copy()}</DialogTitle>
        </DialogHeader>
        <SettingsPanel>
          {WATCH_SPORTS.filter((name) => name !== sport).map((name) => {
            const settings =
              data?.sports.find((entry) => entry.sport === name)?.settings ??
              defaultWatchSportSettings(name);
            const count = settings.pages.length;
            return (
              <button
                key={name}
                type="button"
                role="button"
                disabled={!data || count >= WATCH_MAX_PAGES}
                onClick={() => {
                  mutate({
                    sport: name,
                    settings: { ...settings, pages: [...settings.pages, page] },
                  });
                  toast.success(
                    m.watch_page_copied({ sport: WATCH_SPORT_LABELS[name]() }),
                  );
                  onClose();
                }}
                className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2 text-left text-sm transition-colors enabled:hover:bg-accent disabled:text-muted-foreground"
              >
                <span className="font-medium">
                  {WATCH_SPORT_LABELS[name]()}
                </span>
                <span className="shrink-0 text-muted-foreground">
                  {m.watch_pages_summary({ count })}
                </span>
              </button>
            );
          })}
        </SettingsPanel>
      </DialogContent>
    </Dialog>
  );
}

const HEIGHT_LABELS: Record<WatchRowHeight, () => string> = {
  S: () => m.watch_row_height_small(),
  M: () => m.watch_row_height_medium(),
  L: () => m.watch_row_height_large(),
};

/** A page made of rows: the preview on top changes with every tap */
function PageEditor({
  index,
  ...props
}: RangeProps & {
  index: number;
}) {
  const { sport, settings, update } = props;
  const { pages } = settings;
  const page = pages[index];
  const style = faceStyle(sport, settings);
  const [slot, setSlot] = useState<number | null>(null);
  const rows = pageRows(page);
  const room = WATCH_MAX_FIELDS - page.fields.length;
  const setPages = (next: WatchPage[]) => update({ pages: next });
  const change = (next: WatchPage) =>
    setPages(pages.map((it, i) => (i === index ? next : it)));
  const firstSlots = rows.map((_, i) =>
    rows.slice(0, i).reduce((sum, row) => sum + row.cells.length, 0),
  );

  return (
    <div className="space-y-6">
      <WatchPagePreview
        page={page}
        style={style}
        index={index}
        onSelect={setSlot}
      />
      <div className="space-y-3">
        <p className="px-1 text-sm text-muted-foreground">
          {m.watch_pages_hint()}
        </p>
        <SortableList
          count={rows.length}
          onMove={(from, to) => change(moveRow(page, from, to))}
        >
          {rows.map((row, i) => (
            <SortableCard
              key={i}
              index={i}
              label={m.watch_row_move({ number: i + 1 })}
              disabled={rows.length === 1}
            >
              <div
                className="min-w-0 flex-1 space-y-2 py-2.5"
                data-watch-row={i + 1}
              >
                <div className="flex gap-1.5">
                  {row.cells.map(({ field }, column) => (
                    <button
                      key={column}
                      type="button"
                      role="button"
                      onClick={() => setSlot(firstSlots[i] + column)}
                      className="min-h-10 min-w-0 flex-1 rounded-lg bg-muted px-2 py-1 text-sm font-medium break-words hyphens-auto outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {watchFieldLabel(field)}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <Steps
                    label={m.watch_row_fields()}
                    value={row.cells.length}
                    choices={Array.from(
                      { length: WATCH_MAX_ROW_FIELDS },
                      (_, n) => n + 1,
                    )}
                    text={String}
                    isDisabled={(count) => count - row.cells.length > room}
                    onChange={(count) => change(setRowCount(page, i, count))}
                  />
                  <Steps
                    label={m.watch_row_height()}
                    value={row.height}
                    choices={[...WATCH_ROW_HEIGHTS]}
                    text={(height) => HEIGHT_LABELS[height]()}
                    onChange={(height) => change(setRowHeight(page, i, height))}
                  />
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="mx-0.5 shrink-0 self-start text-muted-foreground"
                aria-label={m.watch_row_remove({ number: i + 1 })}
                disabled={rows.length === 1}
                onClick={() => change(removeRow(page, i))}
              >
                <X className="size-4" />
              </Button>
            </SortableCard>
          ))}
        </SortableList>
        {room > 0 ? (
          <Button
            variant="outline"
            className="w-full border-dashed"
            onClick={() => change(addRow(page))}
          >
            <Plus className="size-4" />
            {m.watch_row_add()}
          </Button>
        ) : (
          <p className="px-1 text-sm text-muted-foreground">
            {m.watch_row_full({ count: WATCH_MAX_FIELDS })}
          </p>
        )}
      </div>
      <WatchPresets
        sportName={WATCH_SPORT_LABELS[sport]()}
        pages={pages}
        index={index}
        style={style}
        onChange={setPages}
      />
      <WatchFieldSettings
        {...props}
        page={page}
        slot={slot}
        style={style}
        onChange={change}
        onClose={() => setSlot(null)}
      />
    </div>
  );
}

/** A few choices side by side, small enough for two in a row */
function Steps<T extends string | number>({
  label,
  value,
  choices,
  text,
  isDisabled,
  onChange,
}: {
  label: string;
  value: T;
  choices: T[];
  text: (choice: T) => string;
  isDisabled?: (choice: T) => boolean;
  onChange: (choice: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex items-center gap-2 text-sm"
    >
      <span className="text-muted-foreground">{label}</span>
      <span className="flex rounded-lg bg-muted p-0.5">
        {choices.map((choice) => (
          <button
            key={choice}
            type="button"
            role="button"
            aria-pressed={choice === value}
            disabled={isDisabled?.(choice)}
            onClick={() => onChange(choice)}
            className="min-h-8 min-w-8 rounded-md px-2 text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 aria-pressed:bg-background aria-pressed:font-medium aria-pressed:text-foreground aria-pressed:shadow-sm"
          >
            {text(choice)}
          </button>
        ))}
      </span>
    </div>
  );
}
