import { ChoiceChip } from '@/components/ui/choice-chip';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { m } from '@/paraglide/messages';
import { cn } from '@/utils/shadcn';
import { useState } from 'react';

import type { AvalancheBulletinDto } from '@openathlete/shared';

import {
  ASPECTS,
  type RegionReport,
  bulletinsOf,
  isValidAt,
} from './avalanche-report';
import { dayText, placeText, problemText, timeText } from './avalanche-text';
import { DangerLevel } from './danger-level';
import type { Avalanche } from './use-avalanche';

/** The last bulletins of a region, in the warning service's words */
export function AvalancheDialog({
  open,
  onOpenChange,
  region,
  avalanche,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  region: RegionReport;
  avalanche: Avalanche;
}) {
  const { now } = avalanche;
  const bulletins = bulletinsOf(avalanche.bulletins, region.id);
  const [chosen, setChosen] = useState<string | null>(null);
  const bulletin =
    bulletins.find(({ id }) => id === chosen) ??
    bulletins.find((each) => isValidAt(each, now)) ??
    bulletins[0];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent mobileFullscreen className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{region.name}</DialogTitle>
          <DialogDescription>{m.avalanche_title()}</DialogDescription>
        </DialogHeader>
        {bulletins.length > 0 && (
          <div
            role="group"
            aria-label={m.avalanche_last()}
            className="flex flex-wrap gap-2"
          >
            {bulletins.map(({ id, validTo }) => (
              <ChoiceChip
                key={id}
                label={dayText(validTo)}
                selected={id === bulletin?.id}
                onToggle={() => setChosen(id)}
              />
            ))}
          </div>
        )}
        {bulletin ? (
          <Bulletin bulletin={bulletin} now={now} />
        ) : (
          <p className="text-sm">{m.avalanche_none_current()}</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Bulletin({
  bulletin,
  now,
}: {
  bulletin: AvalancheBulletinDto;
  now: Date;
}) {
  const { source } = bulletin;
  return (
    <article className="space-y-4 text-sm">
      {Date.parse(bulletin.validTo) <= now.getTime() ? (
        <p className="rounded-md bg-destructive p-3 font-semibold text-white">
          {m.avalanche_expired({ day: dayText(bulletin.validTo) })}
        </p>
      ) : (
        <p className="font-medium">
          {isValidAt(bulletin, now)
            ? m.avalanche_valid_until({ time: timeText(bulletin.validTo) })
            : m.avalanche_valid_from({ time: timeText(bulletin.validFrom) })}
        </p>
      )}
      <ul className="space-y-1">
        {bulletin.dangerRatings.map((rating, index) => (
          <li key={index} className="flex flex-wrap gap-x-2">
            <DangerLevel level={rating.level} />
            <span className="text-muted-foreground">{placeText(rating)}</span>
          </li>
        ))}
      </ul>
      <ul className="space-y-3">
        {bulletin.problems.map((problem, index) => (
          <li key={index} className="flex items-center gap-3">
            {problem.aspects.length > 0 && (
              <AspectRose aspects={problem.aspects} />
            )}
            <span>
              <span className="block font-medium">
                {problemText(problem.kind)}
              </span>
              <span className="text-muted-foreground">
                {placeText(problem)}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {bulletin.highlights && (
        <p className="font-semibold whitespace-pre-line">
          {bulletin.highlights}
        </p>
      )}
      <Words text={bulletin.activity} />
      <Words title={m.avalanche_snowpack()} text={bulletin.snowpack} />
      <Words title={m.avalanche_tendency()} text={bulletin.tendency} />
      <p className="text-xs text-muted-foreground">
        {m.avalanche_source()}{' '}
        <a
          href={source.website}
          target="_blank"
          rel="noreferrer"
          className="underline"
        >
          {source.name}
        </a>
        {source.license && ` (${source.license})`}
        <br />
        {m.routes_terrain_warning()}
      </p>
    </article>
  );
}

function Words({ title, text }: { title?: string; text: string }) {
  if (!text) return null;
  return (
    <section className="space-y-1">
      {title && <h3 className="font-medium">{title}</h3>}
      <p className="whitespace-pre-line">{text}</p>
    </section>
  );
}

/** The aspects a problem lies on, north at the top */
function AspectRose({ aspects }: { aspects: string[] }) {
  const point = (degrees: number) => {
    const angle = ((degrees - 90) * Math.PI) / 180;
    return `${20 + 18 * Math.cos(angle)} ${20 + 18 * Math.sin(angle)}`;
  };
  return (
    <svg
      viewBox="0 0 40 40"
      role="img"
      aria-label={aspects.join(', ')}
      className="size-12 shrink-0"
    >
      {ASPECTS.map((aspect, index) => (
        <path
          key={aspect}
          d={`M20 20 L${point(index * 45 - 21)} A18 18 0 0 1 ${point(index * 45 + 21)} Z`}
          className={cn(
            aspects.includes(aspect) ? 'fill-destructive' : 'fill-muted',
          )}
        />
      ))}
      <text
        x="20"
        y="10"
        textAnchor="middle"
        className="fill-foreground text-[8px] font-bold"
      >
        N
      </text>
    </svg>
  );
}
