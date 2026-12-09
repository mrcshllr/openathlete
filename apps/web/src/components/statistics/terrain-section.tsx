import { useStatisticsTerrainQuery } from '@/api/statistics';
import { useUnits } from '@/hooks/use-units';
import { m } from '@/paraglide/messages';
import { getLocale } from '@/paraglide/runtime';
import { getDateFnsLocale } from '@/utils/locales';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  XAxis,
  YAxis,
} from 'recharts';

import {
  SPORT_TYPE,
  STEEP_DESCENT_PERCENT,
  StatisticsTerrainDto,
} from '@openathlete/shared';

import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '../ui/chart';
import { SkeletonChart } from '../ui/skeleton';
import { ExportButton } from './export-button';
import { QuantileChart } from './quantile-chart';
import { QuickRead, QuickReadLine } from './quick-read';
import { bucketLabel, bucketTick } from './stat-chart-format';
import { StatSection } from './stat-section';
import { Period } from './statistics-period';
import {
  DESCENT_READ_WEEKS,
  DescentWeek,
  descentWeeks,
  recentDescent,
} from './terrain-data';

interface P {
  athleteId: number;
  period: Period | null;
  sport: SPORT_TYPE;
}

const MIN_SLOPES = 3;

const percent = (value: number) => `${value}${m.percent_symbol()}`;

const points = (bins: StatisticsTerrainDto['bins']) =>
  bins.map(({ bin, ...quantiles }) => ({ x: bin, ...quantiles }));

function SlopeCard({
  title,
  bins,
  id,
  color,
}: {
  title: string;
  bins: StatisticsTerrainDto['bins'];
  id: string;
  color: string;
}) {
  const units = useUnits();
  return (
    <Card className="gap-0 py-0" data-terrain={id}>
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-sm font-medium">
          {title}{' '}
          <span className="font-normal text-muted-foreground">
            ({units.verticalSpeedLabel})
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-0">
        <QuantileChart
          points={points(bins)}
          label={title}
          formatX={percent}
          formatY={(value) => `${units.elevation(value)}`}
          color={color}
        />
      </CardContent>
    </Card>
  );
}

/** Metres descended each week, steep ground apart: shown, not judged */
function DescentCard({
  rows,
  race,
}: {
  rows: DescentWeek[];
  race: StatisticsTerrainDto['race'];
}) {
  const units = useUnits();
  const locale = getDateFnsLocale(getLocale());
  const data = rows.map(({ week, steep, gentle }) => ({
    week,
    steep: units.elevation(steep),
    gentle: units.elevation(gentle),
  }));
  return (
    <Card className="gap-0 py-0" data-terrain="descent-weeks">
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-sm font-medium">
          {m.statistics_terrain_descent_weeks()}{' '}
          <span className="font-normal text-muted-foreground">
            ({units.elevationLabel})
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-0">
        <ChartContainer
          config={{
            gentle: {
              label: m.statistics_terrain_descent_gentle(),
              color: 'var(--chart-3)',
            },
            steep: {
              label: m.statistics_terrain_descent_steep({
                percent: STEEP_DESCENT_PERCENT,
              }),
              color: 'var(--chart-5)',
            },
          }}
          className="h-[240px] w-full"
        >
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0 }}>
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="week"
              tickFormatter={(value: string) =>
                bucketTick(value, 'week', locale)
              }
              tick={{ fontSize: 11 }}
              minTickGap={16}
            />
            <YAxis width={44} tick={{ fontSize: 11 }} />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  labelFormatter={(_, payload) => {
                    const row = payload?.[0]?.payload as
                      { week: string } | undefined;
                    return row ? bucketLabel(row.week, 'week', locale) : '';
                  }}
                />
              }
            />
            <Bar
              dataKey="gentle"
              stackId="descent"
              fill="var(--color-gentle)"
            />
            <Bar
              dataKey="steep"
              stackId="descent"
              fill="var(--color-steep)"
              radius={[2, 2, 0, 0]}
            />
            {/* What the weeks are read against: the race in one go */}
            {race && (
              <ReferenceLine
                y={units.elevation(race.descended)}
                stroke="var(--muted-foreground)"
                strokeDasharray="4 4"
                label={{
                  value: race.name,
                  position: 'insideTopRight',
                  fontSize: 11,
                }}
              />
            )}
          </BarChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}

function Terrain({
  athleteId,
  data,
}: {
  athleteId: number;
  data: StatisticsTerrainDto;
}) {
  const units = useUnits();
  const climb = data.bins.filter(({ bin }) => bin > 0);
  const descent = data.bins.filter(({ bin }) => bin < 0);
  // A single point is not a curve
  if (climb.length < MIN_SLOPES && descent.length < MIN_SLOPES) {
    return (
      <Card className="gap-0 py-0">
        <CardContent className="p-6 text-center text-sm text-muted-foreground">
          {m.statistics_terrain_empty()}
        </CardContent>
      </Card>
    );
  }
  const total = (key: 'climbed' | 'descended') =>
    data.classes.reduce((sum, row) => sum + row[key], 0);
  const steepest = [...data.classes].sort((a, b) => b.climbed - a.climbed)[0];
  // The phone app can be newer than a self-hosted server, which then sends
  // no weeks yet
  const weeks = descentWeeks(data.weeks ?? []);
  const recent = recentDescent(weeks);
  const descentLines: QuickReadLine[] = recent
    ? [
        {
          kind: 'observation',
          text: m.statistics_terrain_read_descent({
            amount: `${Math.round(units.elevation(recent.perWeek)).toLocaleString()} ${units.elevationLabel}`,
            weeks: DESCENT_READ_WEEKS,
            share: recent.steepShare,
            percent: STEEP_DESCENT_PERCENT,
          }),
        },
        { kind: 'limit', text: m.statistics_terrain_read_descent_limit() },
      ]
    : [];
  const race = data.race ?? null;
  if (race && race.descended > 0) {
    descentLines.unshift({
      kind: 'observation',
      text: m.statistics_terrain_read_race({
        name: race.name,
        amount: `${Math.round(units.elevation(race.descended)).toLocaleString()} ${units.elevationLabel}`,
        share: Math.round((race.steep / race.descended) * 100),
        percent: STEEP_DESCENT_PERCENT,
      }),
    });
  }
  return (
    <div className="space-y-4">
      <QuickRead
        lines={[
          ...(steepest && steepest.climbed > 0
            ? [
                {
                  kind: 'observation' as const,
                  text: m.statistics_terrain_read_share({
                    share: Math.round(
                      (steepest.climbed / total('climbed')) * 100,
                    ),
                    from: steepest.from,
                    to: steepest.from + 5,
                  }),
                },
              ]
            : []),
          ...descentLines,
          { kind: 'limit', text: m.statistics_terrain_read_limit() },
        ]}
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {climb.length >= MIN_SLOPES && (
          <SlopeCard
            id="climb"
            title={m.statistics_terrain_climb()}
            bins={climb}
            color="var(--chart-2)"
          />
        )}
        {descent.length >= MIN_SLOPES && (
          <SlopeCard
            id="descent"
            title={m.statistics_terrain_descent()}
            bins={descent}
            color="var(--chart-3)"
          />
        )}
      </div>
      <div className="flex justify-end">
        <ExportButton
          athleteId={athleteId}
          name="terrain"
          header={['slope_percent', 'low', 'median', 'high', 'activities']}
          rows={() =>
            data.bins.map(({ bin, low, median, high, count }) => [
              bin,
              low,
              median,
              high,
              count,
            ])
          }
        />
      </div>
      {weeks.length > 1 && <DescentCard rows={weeks} race={race} />}
      <Card className="gap-0 py-0">
        <CardHeader className="p-4 pb-2">
          <CardTitle className="text-sm font-medium">
            {m.statistics_terrain_classes()}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4 pt-0">
          <table className="w-full text-sm tabular-nums">
            <thead className="text-muted-foreground">
              <tr>
                <th className="py-1 text-left font-normal">
                  {m.statistics_terrain_slope()}
                </th>
                <th className="py-1 text-right font-normal">D+</th>
                <th className="py-1 text-right font-normal">D-</th>
              </tr>
            </thead>
            <tbody>
              {data.classes.map((row) => (
                <tr key={row.from} className="border-t">
                  <td className="py-1">
                    {row.from === 20
                      ? `20${m.percent_symbol()}+`
                      : `${row.from}-${row.from + 5}${m.percent_symbol()}`}
                  </td>
                  <td className="py-1 text-right">
                    {units.elevation(row.climbed).toLocaleString()}{' '}
                    {units.elevationLabel}
                  </td>
                  <td className="py-1 text-right">
                    {units.elevation(row.descended).toLocaleString()}{' '}
                    {units.elevationLabel}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

export function TerrainSection({ athleteId, period, sport }: P) {
  return (
    <StatSection plain id="terrain" title={m.statistics_capacity_terrain()}>
      {(visible) => (
        <TerrainData
          athleteId={athleteId}
          period={period}
          sport={sport}
          visible={visible}
        />
      )}
    </StatSection>
  );
}

function TerrainData({
  athleteId,
  period,
  sport,
  visible,
}: P & { visible: boolean }) {
  const { data } = useStatisticsTerrainQuery(
    {
      athleteId,
      sport,
      from: period?.start ?? new Date(0),
      to: period?.end ?? new Date(0),
    },
    visible && !!period,
  );
  if (!data) {
    return (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SkeletonChart className="h-[340px] rounded-xl" />
        <SkeletonChart className="h-[340px] rounded-xl" />
      </div>
    );
  }
  return <Terrain athleteId={athleteId} data={data} />;
}
