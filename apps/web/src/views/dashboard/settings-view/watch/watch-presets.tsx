import {
  useCreateWatchPresetMutation,
  useDeleteWatchPresetMutation,
  useRenameWatchPresetMutation,
  useWatchPresetsQuery,
} from '@/api/watch';
import { ConfirmAction } from '@/components/confirm-action';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { m } from '@/paraglide/messages';
import { ChevronRight, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import {
  WATCH_MAX_PAGES,
  WatchPreset,
  WatchSportSettings,
} from '@openathlete/shared';

import { SettingsPanel, SettingsSection } from '../settings-section';
import { FaceStyle } from './watch-face-layout';
import { WatchPagePicture } from './watch-page-preview';

type Pages = WatchSportSettings['pages'];

/** Data pages saved under a name, to use again in any sport */
export function WatchPresets({
  sportName,
  pages,
  index,
  style,
  onChange,
}: {
  sportName: string;
  pages: Pages;
  /** The page being edited; none in the list of them */
  index?: number;
  style: FaceStyle;
  onChange: (pages: Pages) => void;
}) {
  const { data, isError } = useWatchPresetsQuery();
  const [saving, setSaving] = useState<{ name: string; pages: Pages } | null>(
    null,
  );
  const [opened, setOpened] = useState<number | null>(null);
  const presets = data?.presets ?? [];
  const preset = presets.find((it) => it.watchPresetId === opened);

  const use = (next: Pages) => {
    const before = pages;
    onChange(next);
    setOpened(null);
    toast.success(m.watch_preset_applied(), {
      action: {
        label: m.calendar_link_undo(),
        onClick: () => onChange(before),
      },
    });
  };

  return (
    <SettingsSection
      title={m.watch_presets()}
      description={m.watch_presets_hint()}
    >
      <SettingsPanel>
        {isError && !data && (
          <p className="px-4 py-3 text-sm text-muted-foreground">
            {m.watch_presets_failed()}
          </p>
        )}
        {presets.map((it) => (
          <button
            key={it.watchPresetId}
            type="button"
            // The settings page gives plain buttons a fixed height
            role="button"
            data-watch-preset={it.watchPresetId}
            onClick={() => setOpened(it.watchPresetId)}
            className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent"
          >
            <WatchPagePicture
              page={it.pages[0]}
              style={style}
              className="w-12 shrink-0"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{it.name}</span>
              <span className="block text-sm text-muted-foreground">
                {m.watch_pages_summary({ count: it.pages.length })}
              </span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </button>
        ))}
        <div className="flex flex-wrap gap-2 px-4 py-3">
          {index !== undefined && (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setSaving({
                  name: `${sportName} ${m.watch_page_number({ number: index + 1 })}`,
                  pages: [pages[index]],
                })
              }
            >
              {m.watch_preset_save_page()}
            </Button>
          )}
          {index === undefined && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSaving({ name: sportName, pages })}
            >
              {m.watch_preset_save_all()}
            </Button>
          )}
        </div>
      </SettingsPanel>
      {saving && (
        <SavePresetDialog {...saving} onClose={() => setSaving(null)} />
      )}
      {preset && (
        <PresetDialog
          preset={preset}
          pages={pages}
          index={index}
          style={style}
          onUse={use}
          onClose={() => setOpened(null)}
        />
      )}
    </SettingsSection>
  );
}

/** Asks for the name the pages are saved under */
export function SavePresetDialog({
  name,
  pages,
  onClose,
}: {
  name: string;
  pages: Pages;
  onClose: () => void;
}) {
  const create = useCreateWatchPresetMutation({
    onError: () => toast.error(m.watch_preset_failed()),
  });
  return (
    <NameDialog
      title={m.watch_preset_save()}
      name={name}
      pending={create.isPending}
      onClose={onClose}
      onSave={(next) =>
        create.mutate(
          { name: next, pages },
          {
            onSuccess: () => {
              onClose();
              toast.success(m.watch_preset_saved());
            },
          },
        )
      }
    />
  );
}

/** What to do with a preset: put its pages in, rename it, delete it */
function PresetDialog({
  preset,
  pages,
  index,
  style,
  onUse,
  onClose,
}: {
  preset: WatchPreset;
  pages: Pages;
  index?: number;
  style: FaceStyle;
  onUse: (pages: Pages) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<'rename' | 'delete' | null>(null);
  const failed = { onError: () => toast.error(m.watch_preset_failed()) };
  const rename = useRenameWatchPresetMutation(failed);
  const remove = useDeleteWatchPresetMutation(failed);
  const count = preset.pages.length;
  const hasRoom = pages.length + count <= WATCH_MAX_PAGES;
  const id = preset.watchPresetId;

  if (step === 'rename')
    return (
      <NameDialog
        title={m.rename()}
        name={preset.name}
        pending={rename.isPending}
        onClose={() => setStep(null)}
        onSave={(name) =>
          rename.mutate({ id, name }, { onSuccess: () => setStep(null) })
        }
      />
    );
  return (
    <>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle className="pr-8">{preset.name}</DialogTitle>
          </DialogHeader>
          <div className="flex justify-center gap-2">
            {preset.pages.map((page, i) => (
              <WatchPagePicture
                key={i}
                page={page}
                style={style}
                className="w-full max-w-32 min-w-0"
              />
            ))}
          </div>
          <div className="grid gap-2">
            {count === 1 && index !== undefined && (
              <Button
                onClick={() =>
                  onUse(
                    pages.map((page, i) =>
                      i === index ? preset.pages[0] : page,
                    ),
                  )
                }
              >
                {m.watch_preset_replace_page({ number: index + 1 })}
              </Button>
            )}
            <Button
              variant="outline"
              disabled={!hasRoom}
              onClick={() => onUse([...pages, ...preset.pages])}
            >
              {m.watch_preset_add({ count })}
            </Button>
            {!hasRoom && (
              <p className="text-center text-sm text-muted-foreground">
                {m.watch_preset_full({ count: WATCH_MAX_PAGES })}
              </p>
            )}
            <Button variant="outline" onClick={() => onUse(preset.pages)}>
              {m.watch_preset_replace_all()}
            </Button>
          </div>
          <div className="flex justify-between gap-2 border-t pt-3">
            <Button variant="ghost" onClick={() => setStep('rename')}>
              <Pencil className="size-4" />
              {m.rename()}
            </Button>
            <Button
              variant="ghost"
              className="text-destructive"
              onClick={() => setStep('delete')}
            >
              <Trash2 className="size-4" />
              {m.watch_preset_remove()}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <ConfirmAction
        open={step === 'delete'}
        onClose={() => setStep(null)}
        onConfirm={() => remove.mutate(id, { onSuccess: onClose })}
        title={m.watch_preset_remove()}
        message={m.watch_preset_remove_confirm()}
      />
    </>
  );
}

function NameDialog({
  title,
  name,
  pending,
  onSave,
  onClose,
}: {
  title: string;
  name: string;
  pending: boolean;
  onSave: (name: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(name);
  const next = text.trim();
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (next) onSave(next);
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="watch-preset-name">{m.name()}</Label>
            <Input
              id="watch-preset-name"
              value={text}
              maxLength={40}
              autoComplete="off"
              onChange={(change) => setText(change.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {m.cancel()}
            </Button>
            <Button type="submit" disabled={!next || pending}>
              {m.save()}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
