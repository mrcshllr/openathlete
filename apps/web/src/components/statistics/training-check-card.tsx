import { useTrainingCheckQuery } from '@/api/statistics';
import { useFeature } from '@/hooks/use-feature';
import { m } from '@/paraglide/messages';
import { getLocale } from '@/paraglide/runtime';
import { getDateLocale } from '@/utils/locales';
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  Scatter,
  XAxis,
  YAxis,
} from 'recharts';

import { Feature, TrainingCheckDto } from '@openathlete/shared';

import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '../ui/chart';
import { SkeletonChart } from '../ui/skeleton';
import { QuickRead, QuickReadLine } from './quick-read';

type Fitness = TrainingCheckDto['fitness'];

const COLOR = 'var(--chart-2)';
/**
 * Below this, a change rarely reads: the median of the smallest readable
 * change on the hosted instance, 50 athletes (PR #192)
 */
const READABLE_BPM = 5;

const TONES: Record<Fitness['status'], string> = {
  BETTER: 'text-emerald-700 dark:text-emerald-400',
  WORSE: 'text-amber-700 dark:text-amber-400',
  SAME: 'text-foreground',
  OPEN: 'text-muted-foreground',
};

/** The answer, in one sentence built from the figures */
function verdict(
  fitness: Fitness,
  bpm: (value: number, withSign?: boolean) => string,
): string {
  const { status, change, counts, needed } = fitness;
  if (status === 'OPEN' || change === null) {
    return m.training_check_open({
      current: counts[0],
      previous: counts[1],
      needed,
    });
  }
  if (status === 'BETTER') {
    return m.training_check_better({ change: bpm(Math.abs(change)) });
  }
  if (status === 'WORSE') {
    return m.training_check_worse({ change: bpm(Math.abs(change)) });
  }
  return m.training_check_same({ change: bpm(change, true) });
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function CheckChart({ data }: { data: TrainingCheckDto }) {
  const { fitness } = data;
  const locale = getLocale();
  const day = new Intl.DateTimeFormat(getDateLocale(locale), {
    day: 'numeric',
    month: 'short',
  });
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const from = data.from.getTime();
  const split = data.split.getTime();
  const to = data.to.getTime();
  const runs = fitness.runs.map((run) => ({
    x: run.date.getTime(),
    score: run.score,
  }));
  const median = (start: number, end: number, value: number | null) =>
    value === null
      ? []
      : [
          { x: start, median: value },
          { x: end, median: value },
        ];
  const labels: Record<string, string> = {
    score: m.training_check_chart_runs(),
    median: m.training_check_chart_median(),
  };
  return (
    <ChartContainer
      config={{ score: { label: labels.score, color: COLOR } }}
      className="h-[260px] w-full"
    >
      <ComposedChart margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="x"
          type="number"
          scale="time"
          domain={[from, to]}
          tickFormatter={(x: number) => day.format(new Date(x))}
          tick={{ fontSize: 11 }}
          minTickGap={32}
          allowDuplicatedCategory={false}
        />
        <YAxis
          width={40}
          domain={['auto', 'auto']}
          tick={{ fontSize: 11 }}
          tickFormatter={(value: number) => number.format(value)}
        />
        <ChartTooltip
          content={
            <ChartTooltipContent
              hideIndicator
              labelFormatter={(_, payload) => {
                const point = payload?.[0]?.payload;
                return point ? day.format(new Date(point.x)) : '';
              }}
              formatter={(value, name) => (
                <div className="flex w-full items-center gap-2 text-xs text-muted-foreground">
                  {labels[String(name)] ?? String(name)}
                  <span className="ml-auto font-mono font-medium tabular-nums text-foreground">
                    {number.format(Number(value))} {m.training_check_unit()}
                  </span>
                </div>
              )}
            />
          }
        />
        <ReferenceLine x={split} stroke="var(--border)" strokeDasharray="4 4" />
        <ReferenceLine y={0} stroke="var(--border)" />
        <Scatter
          data={runs}
          dataKey="score"
          fill={COLOR}
          fillOpacity={0.5}
          isAnimationActive={false}
        />
        {[
          median(from, split, fitness.previous),
          median(split, to, fitness.current),
        ].map((points, index) => (
          <Line
            key={index}
            data={points}
            dataKey="median"
            stroke={COLOR}
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
        ))}
      </ComposedChart>
    </ChartContainer>
  );
}

function Check({ data }: { data: TrainingCheckDto }) {
  const { fitness } = data;
  const locale = getLocale();
  const plain = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const signed = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 1,
    signDisplay: 'exceptZero',
  });
  const bpm = (value: number, withSign = false) =>
    (withSign ? signed : plain).format(value);
  const day = new Intl.DateTimeFormat(getDateLocale(locale), {
    day: 'numeric',
    month: 'short',
  });
  const unit = m.training_check_unit();
  const lines: QuickReadLine[] = [
    {
      kind: 'limit',
      text: m.training_check_limit_size({ bpm: READABLE_BPM }),
    },
    ...(fitness.noise !== null
      ? [
          {
            kind: 'limit' as const,
            text: m.training_check_limit_noise({ noise: bpm(fitness.noise) }),
          },
        ]
      : []),
    { kind: 'limit', text: m.training_check_limit_season() },
  ];

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {fitness.basis === 'POWER'
          ? m.training_check_what_power()
          : m.training_check_what_speed()}
      </p>
      <p
        className={`text-base font-medium ${TONES[fitness.status]}`}
        data-check-status={fitness.status}
      >
        {verdict(fitness, bpm)}
      </p>
      {fitness.status === 'OPEN' && (
        <p className="text-sm text-muted-foreground">
          {m.training_check_open_hint()}
        </p>
      )}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Figure
          label={m.training_check_change()}
          value={
            fitness.change === null
              ? '–'
              : `${bpm(fitness.change, true)}${
                  fitness.margin === null ? '' : ` ± ${bpm(fitness.margin)}`
                } ${unit}`
          }
        />
        <Figure
          label={m.training_check_last()}
          value={
            fitness.current === null
              ? '–'
              : `${bpm(fitness.current, true)} ${unit}`
          }
        />
        <Figure
          label={m.training_check_before()}
          value={
            fitness.previous === null
              ? '–'
              : `${bpm(fitness.previous, true)} ${unit}`
          }
        />
        <Figure
          label={m.training_check_runs()}
          value={`${fitness.counts[0]} · ${fitness.counts[1]}`}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        {m.training_check_windows({
          from: day.format(data.from),
          split: day.format(data.split),
          to: day.format(data.to),
        })}
      </p>
      {fitness.runs.length > 0 ? (
        <>
          <CheckChart data={data} />
          <p className="text-xs text-muted-foreground">
            {m.training_check_axis()}
          </p>
        </>
      ) : (
        <p className="p-6 text-center text-sm text-muted-foreground">
          {m.training_check_empty()}
        </p>
      )}
      <QuickRead lines={lines} />
    </div>
  );
}

/**
 * Is the runner getting fitter? Heart rate at the same output on flat
 * ground, the last six weeks against the six before. The verdict and its
 * method are the API's (training-check.ts): this shows them.
 */
export function TrainingCheckCard({ athleteId }: { athleteId: number }) {
  const { available } = useFeature(Feature.TRAINING_CHECK);
  const { data } = useTrainingCheckQuery(athleteId, available);
  if (!available) return null;
  return (
    <Card className="gap-0 py-0" data-training-check>
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-sm font-medium">
          {m.training_check_title()}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-0">
        {data ? (
          <Check data={data} />
        ) : (
          <SkeletonChart className="h-[360px] rounded-xl" />
        )}
      </CardContent>
    </Card>
  );
}
