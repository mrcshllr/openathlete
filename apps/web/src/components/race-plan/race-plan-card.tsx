import {
  RaceCourseAPI,
  useRaceCourseQuery,
  useRemoveRaceCourseMutation,
  useUpdateRaceCourseMutation,
  useUploadRaceCourseMutation,
} from '@/api/race-course';
import { useFeature } from '@/hooks/use-feature';
import { useUnits } from '@/hooks/use-units';
import { m } from '@/paraglide/messages';
import { getLocale } from '@/paraglide/runtime';
import { downloadFile } from '@/utils/csv';
import { getDateLocale } from '@/utils/locales';
import { Download, Plus, Printer, Send, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';

import {
  CompetitionEvent,
  ESTIMATE_SPREAD,
  Feature,
  MAX_CARBS_PER_HOUR,
  MAX_PLAN_FADE,
  RaceCourseDto,
  RaceWaypointDto,
} from '@openathlete/shared';

import { Map } from '../map/map';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { ChartContainer } from '../ui/chart';
import { Input } from '../ui/input';
import { clockAfter, formatRaceTime, parseRaceTime } from './race-plan-format';
import { PlanSheet, printPlanSheet } from './race-plan-print';

/** A waypoint as it is typed: every field text until it is saved */
interface Row {
  name: string;
  distance: string;
  stop: string;
  cutoff: string;
}

/** The profile is drawn from at most this many points */
const CHART_POINTS = 400;
/** The course on the map, from at most this many */
const MAP_POINTS = 2000;
/** Heat and altitude are named once they change the estimate by a minute */
const CONDITIONS_MIN_SECONDS = 60;

/** The course on a map, a pin at each waypoint */
function CourseMap({ course }: { course: RaceCourseDto }) {
  const { distance, latlng } = course.profile;
  if (!latlng.length) return null;
  const step = Math.max(1, Math.ceil(latlng.length / MAP_POINTS));
  const polyline = latlng.filter(
    (_, index) => index % step === 0 || index === latlng.length - 1,
  );
  // The sample of the course nearest to each waypoint
  const pins = course.waypoints.map((waypoint) => {
    const after = distance.findIndex((metres) => metres >= waypoint.distance);
    return latlng[after === -1 ? latlng.length - 1 : after];
  });
  return (
    <div data-race-plan-map aria-label={m.race_plan_map()} role="img">
      <Map
        polyline={polyline}
        pins={pins}
        className="h-[240px] w-full rounded-md print:hidden"
      />
    </div>
  );
}

function Profile({ course }: { course: RaceCourseDto }) {
  const units = useUnits();
  const { distance, altitude } = course.profile;
  const step = Math.max(1, Math.ceil(distance.length / CHART_POINTS));
  const data: { distance: number; altitude: number }[] = [];
  distance.forEach((metres, index) => {
    if (index % step === 0 || index === distance.length - 1) {
      data.push({
        distance: units.distanceValue(metres),
        altitude: units.elevation(altitude[index]),
      });
    }
  });
  return (
    <ChartContainer
      config={{
        altitude: { label: units.elevationLabel, color: 'var(--chart-2)' },
      }}
      className="h-[180px] w-full"
    >
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="distance"
          type="number"
          domain={[0, 'dataMax']}
          tick={{ fontSize: 11 }}
          tickFormatter={(value: number) => `${Math.round(value)}`}
        />
        <YAxis
          width={44}
          tick={{ fontSize: 11 }}
          domain={['dataMin', 'dataMax']}
          tickFormatter={(value: number) => `${Math.round(value)}`}
        />
        <Area
          dataKey="altitude"
          type="monotone"
          stroke="var(--color-altitude)"
          fill="var(--color-altitude)"
          fillOpacity={0.2}
          isAnimationActive={false}
        />
        {course.waypoints.map((waypoint) => (
          <ReferenceLine
            key={`${waypoint.name}-${waypoint.distance}`}
            x={units.distanceValue(waypoint.distance)}
            stroke="var(--muted-foreground)"
            strokeDasharray="3 3"
          />
        ))}
      </AreaChart>
    </ChartContainer>
  );
}

function Plan({
  event,
  course,
}: {
  event: CompetitionEvent;
  course: RaceCourseDto;
}) {
  const units = useUnits();
  const locale = getDateLocale(getLocale());
  const start = new Date(event.startDate);
  if (!course.plan) {
    return (
      <p className="text-sm text-muted-foreground" data-race-plan-none>
        {m.race_plan_no_basis()}
      </p>
    );
  }
  const { legs, totalSeconds, basis } = course.plan;
  const fade = course.fade ?? course.ownFade;
  const fueled = course.carbsPerHour !== null;
  return (
    <div className="space-y-2" data-race-plan={basis}>
      {basis === 'estimate' && (
        <p className="text-sm text-muted-foreground">
          {m.race_plan_estimate({
            low: formatRaceTime(totalSeconds * (1 - ESTIMATE_SPREAD)),
            high: formatRaceTime(totalSeconds * (1 + ESTIMATE_SPREAD)),
          })}
        </p>
      )}
      {!!fade && (
        <p className="text-sm text-muted-foreground">
          {m.race_plan_fade({ percent: Math.round(fade * 100) })}
        </p>
      )}
      {course.conditionSeconds !== null &&
        Math.abs(course.conditionSeconds) >= CONDITIONS_MIN_SECONDS && (
          <p
            className="text-sm text-muted-foreground"
            data-race-plan-conditions
          >
            {course.conditionSeconds > 0
              ? m.race_plan_conditions_slower({
                  time: formatRaceTime(course.conditionSeconds),
                })
              : m.race_plan_conditions_faster({
                  time: formatRaceTime(-course.conditionSeconds),
                })}
          </p>
        )}
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-1 text-left font-normal">
                {m.race_plan_waypoints()}
              </th>
              <th className="py-1 text-right font-normal">
                {units.distanceLabel}
              </th>
              <th className="py-1 text-right font-normal">D+</th>
              <th className="py-1 text-right font-normal">D-</th>
              <th className="py-1 text-right font-normal">
                {m.race_plan_leg()}
              </th>
              <th className="py-1 text-right font-normal">
                {m.race_plan_arrival()}
              </th>
              <th className="py-1 text-right font-normal">
                {m.race_plan_elapsed()}
              </th>
              <th className="py-1 text-right font-normal">
                {m.race_plan_margin()}
              </th>
              {fueled && (
                <th className="py-1 text-right font-normal">
                  {m.race_plan_carbs_leg()}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {legs.map((leg) => (
              <tr key={`${leg.name}-${leg.distance}`} className="border-t">
                <td className="py-1">{leg.name || m.race_plan_finish()}</td>
                <td className="py-1 text-right">
                  {units.formatDist(leg.distance)}
                </td>
                <td className="py-1 text-right">
                  {Math.round(units.elevation(leg.climb))}
                </td>
                <td className="py-1 text-right">
                  {Math.round(units.elevation(leg.descent))}
                </td>
                <td className="py-1 text-right">
                  {formatRaceTime(leg.movingSeconds)}
                </td>
                <td className="py-1 text-right">
                  {clockAfter(start, leg.arrival, locale)}
                </td>
                <td className="py-1 text-right">
                  {formatRaceTime(leg.arrival)}
                </td>
                <td
                  className={
                    leg.cutoffMargin !== null && leg.cutoffMargin < 0
                      ? 'py-1 text-right text-destructive'
                      : 'py-1 text-right'
                  }
                >
                  {leg.cutoffMargin === null
                    ? ''
                    : formatRaceTime(leg.cutoffMargin)}
                </td>
                {fueled && <td className="py-1 text-right">{leg.carbs}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Settings({
  eventId,
  course,
}: {
  eventId: number;
  course: RaceCourseDto;
}) {
  const units = useUnits();
  const update = useUpdateRaceCourseMutation(eventId);
  const [target, setTarget] = useState(
    course.targetSeconds ? formatRaceTime(course.targetSeconds) : '',
  );
  const [carbs, setCarbs] = useState(
    course.carbsPerHour === null ? '' : `${course.carbsPerHour}`,
  );
  const [temperature, setTemperature] = useState(
    course.temperature === null ? '' : `${course.temperature}`,
  );
  const [fade, setFade] = useState(
    course.fade === null ? '' : `${Math.round(course.fade * 100)}`,
  );
  const [rows, setRows] = useState<Row[]>(() =>
    course.waypoints.map((waypoint) => ({
      name: waypoint.name,
      distance: units.formatDist(waypoint.distance),
      stop: waypoint.stopSeconds
        ? `${Math.round(waypoint.stopSeconds / 60)}`
        : '',
      cutoff:
        waypoint.cutoffSeconds === null
          ? ''
          : formatRaceTime(waypoint.cutoffSeconds),
    })),
  );
  const change = (index: number, field: keyof Row, value: string) =>
    setRows((before) =>
      before.map((row, at) =>
        at === index ? { ...row, [field]: value } : row,
      ),
    );

  const save = () => {
    const targetSeconds = parseRaceTime(target);
    const metresPerUnit = 1 / units.distanceValue(1);
    const waypoints: RaceWaypointDto[] = [];
    for (const row of rows) {
      // A line left empty is no waypoint
      if (!row.name.trim() && !row.distance.trim()) continue;
      const distance = Number(row.distance.replace(',', '.')) * metresPerUnit;
      const cutoff = parseRaceTime(row.cutoff);
      const stop = row.stop.trim() ? Number(row.stop.replace(',', '.')) : 0;
      if (
        !row.name.trim() ||
        !(distance > 0) ||
        distance >= course.distance ||
        cutoff === null ||
        !(stop >= 0)
      ) {
        toast.error(m.race_plan_waypoint_invalid({ name: row.name || '?' }));
        return;
      }
      waypoints.push({
        name: row.name.trim(),
        distance: Math.round(distance),
        stopSeconds: Math.round(stop * 60),
        cutoffSeconds: cutoff ?? null,
      });
    }
    if (targetSeconds === null) {
      toast.error(m.race_plan_target_invalid());
      return;
    }
    const carbsPerHour = carbs.trim() ? Math.round(Number(carbs)) : null;
    if (
      carbsPerHour !== null &&
      !(carbsPerHour >= 0 && carbsPerHour <= MAX_CARBS_PER_HOUR)
    ) {
      toast.error(m.race_plan_carbs_invalid({ max: MAX_CARBS_PER_HOUR }));
      return;
    }
    const degrees = temperature.trim()
      ? Number(temperature.replace(',', '.'))
      : null;
    if (degrees !== null && !(degrees >= -30 && degrees <= 50)) {
      toast.error(m.race_plan_temperature_invalid());
      return;
    }
    const maxFade = MAX_PLAN_FADE * 100;
    const fadePercent = fade.trim() ? Number(fade.replace(',', '.')) : null;
    if (fadePercent !== null && !(fadePercent >= 0 && fadePercent <= maxFade)) {
      toast.error(m.race_plan_fade_invalid({ max: maxFade }));
      return;
    }
    update.mutate(
      {
        waypoints,
        targetSeconds: targetSeconds ?? null,
        carbsPerHour,
        temperature: degrees,
        fade: fadePercent === null ? null : fadePercent / 100,
      },
      {
        onSuccess: () => toast.success(m.race_plan_saved()),
        onError: () => toast.error(m.race_plan_save_failed()),
      },
    );
  };

  return (
    <div className="space-y-3 print:hidden" data-race-plan-settings>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">{m.race_plan_target()}</span>
        <Input
          value={target}
          onChange={(event) => setTarget(event.target.value)}
          placeholder="12:30"
          inputMode="numeric"
          className="max-w-32"
          data-race-plan-target
        />
        <span className="block text-xs text-muted-foreground">
          {m.race_plan_target_hint()}
        </span>
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">{m.race_plan_carbs()}</span>
        <Input
          value={carbs}
          onChange={(event) => setCarbs(event.target.value)}
          inputMode="numeric"
          className="max-w-32"
          data-race-plan-carbs
        />
        <span className="block text-xs text-muted-foreground">
          {m.race_plan_carbs_hint()}
        </span>
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">{m.race_plan_temperature()}</span>
        <Input
          value={temperature}
          onChange={(event) => setTemperature(event.target.value)}
          inputMode="decimal"
          className="max-w-32"
          data-race-plan-temperature
        />
        <span className="block text-xs text-muted-foreground">
          {m.race_plan_temperature_hint()}
        </span>
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">{m.race_plan_fade_field()}</span>
        <Input
          value={fade}
          onChange={(event) => setFade(event.target.value)}
          inputMode="decimal"
          className="max-w-32"
          data-race-plan-fade
        />
        <span className="block text-xs text-muted-foreground">
          {course.ownFade === null
            ? m.race_plan_fade_hint_none()
            : m.race_plan_fade_hint({
                percent: Math.round(course.ownFade * 100),
              })}
        </span>
      </label>
      <div className="space-y-2">
        <p className="text-sm font-medium">{m.race_plan_waypoints()}</p>
        {rows.length > 0 && (
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 text-xs text-muted-foreground">
            <span>{m.race_plan_waypoint_name()}</span>
            <span>{units.distanceLabel}</span>
            <span>{m.race_plan_waypoint_stop()}</span>
            <span>{m.race_plan_waypoint_cutoff()}</span>
            <span />
          </div>
        )}
        {rows.map((row, index) => (
          <div
            // Rows have no identity of their own until they are saved
            key={index}
            className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-2"
            data-race-plan-waypoint
          >
            <Input
              value={row.name}
              onChange={(event) => change(index, 'name', event.target.value)}
              aria-label={m.race_plan_waypoint_name()}
              maxLength={60}
            />
            <Input
              value={row.distance}
              onChange={(event) =>
                change(index, 'distance', event.target.value)
              }
              aria-label={units.distanceLabel}
              inputMode="decimal"
            />
            <Input
              value={row.stop}
              onChange={(event) => change(index, 'stop', event.target.value)}
              aria-label={m.race_plan_waypoint_stop()}
              inputMode="numeric"
            />
            <Input
              value={row.cutoff}
              onChange={(event) => change(index, 'cutoff', event.target.value)}
              aria-label={m.race_plan_waypoint_cutoff()}
              placeholder="12:30"
              inputMode="numeric"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() =>
                setRows((before) => before.filter((_, at) => at !== index))
              }
              aria-label={m.race_plan_waypoint_remove()}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            setRows((before) => [
              ...before,
              { name: '', distance: '', stop: '', cutoff: '' },
            ])
          }
          data-race-plan-add
        >
          <Plus className="size-4" />
          {m.race_plan_waypoint_add()}
        </Button>
      </div>
      <Button
        type="button"
        onClick={save}
        disabled={update.isPending}
        data-race-plan-save
      >
        {m.race_plan_save()}
      </Button>
    </div>
  );
}

/**
 * The pacing plan of a race: its course from a GPX file, its waypoints with
 * their stops and cut-offs, a target time, and the arrival at each waypoint
 * reckoned from the athlete's own speed on each slope.
 */
export function RacePlanCard({ event }: { event: CompetitionEvent }) {
  // Early access: nothing is asked of the API for someone without it
  const { available } = useFeature(Feature.RACE_PLAN);
  return available ? <PlanCard event={event} /> : null;
}

function PlanCard({ event }: { event: CompetitionEvent }) {
  const units = useUnits();
  const locale = getDateLocale(getLocale());
  const [sending, setSending] = useState(false);
  const { data: course, isLoading } = useRaceCourseQuery(event.eventId);
  const upload = useUploadRaceCourseMutation(event.eventId);
  const remove = useRemoveRaceCourseMutation(event.eventId);
  const picker = useRef<HTMLInputElement>(null);
  if (isLoading) return null;

  const pick = (file: File | undefined) => {
    if (!file) return;
    upload.mutate(file, {
      onError: () => toast.error(m.race_plan_upload_failed()),
    });
  };

  const courseLine = (of: RaceCourseDto) =>
    `${units.formatDist(of.distance)} ${units.distanceLabel} · D+ ${Math.round(
      units.elevation(of.climb),
    ).toLocaleString()} ${units.elevationLabel} · D- ${Math.round(
      units.elevation(of.descent),
    ).toLocaleString()} ${units.elevationLabel}`;

  /** The plan as a sheet of paper: the table of the card, without the fields */
  const sheet = (of: RaceCourseDto): PlanSheet | null => {
    if (!of.plan) return null;
    const start = new Date(event.startDate);
    const fueled = of.carbsPerHour !== null;
    return {
      title: event.name,
      summary: courseLine(of),
      notes:
        of.plan.basis === 'estimate'
          ? [
              m.race_plan_estimate({
                low: formatRaceTime(
                  of.plan.totalSeconds * (1 - ESTIMATE_SPREAD),
                ),
                high: formatRaceTime(
                  of.plan.totalSeconds * (1 + ESTIMATE_SPREAD),
                ),
              }),
            ]
          : [],
      headers: [
        m.race_plan_waypoints(),
        units.distanceLabel,
        'D+',
        'D-',
        m.race_plan_leg(),
        m.race_plan_arrival(),
        m.race_plan_elapsed(),
        m.race_plan_margin(),
        ...(fueled ? [m.race_plan_carbs_leg()] : []),
      ],
      rows: of.plan.legs.map((leg) => [
        leg.name || m.race_plan_finish(),
        units.formatDist(leg.distance),
        `${Math.round(units.elevation(leg.climb))}`,
        `${Math.round(units.elevation(leg.descent))}`,
        formatRaceTime(leg.movingSeconds),
        clockAfter(start, leg.arrival, locale),
        formatRaceTime(leg.arrival),
        leg.cutoffMargin === null ? '' : formatRaceTime(leg.cutoffMargin),
        ...(fueled ? [`${leg.carbs ?? ''}`] : []),
      ]),
    };
  };

  const send = () => {
    setSending(true);
    RaceCourseAPI.sendToSuunto(event.eventId)
      .then(() => toast.success(m.race_plan_send_done()))
      .catch(() => toast.error(m.race_plan_send_failed()))
      .finally(() => setSending(false));
  };

  return (
    <Card data-race-plan-card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle>{m.race_plan_title()}</CardTitle>
        <div className="flex gap-2 print:hidden">
          <input
            ref={picker}
            type="file"
            accept=".gpx,application/gpx+xml"
            className="hidden"
            data-race-plan-file
            onChange={(change) => {
              pick(change.target.files?.[0]);
              change.target.value = '';
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={upload.isPending}
            onClick={() => picker.current?.click()}
          >
            <Upload className="size-4" />
            {course ? m.race_plan_replace() : m.race_plan_upload()}
          </Button>
          {course && (
            <>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() =>
                  RaceCourseAPI.gpx(event.eventId)
                    .then((file) => downloadFile(`${event.name}.gpx`, file))
                    .catch(() => toast.error(m.race_plan_download_failed()))
                }
                aria-label={m.race_plan_download()}
                title={m.race_plan_download()}
                data-race-plan-download
              >
                <Download className="size-4" />
              </Button>
              {course.sendTo.includes('suunto') && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={sending}
                  onClick={send}
                  aria-label={m.race_plan_send_suunto()}
                  title={m.race_plan_send_suunto()}
                  data-race-plan-send
                >
                  <Send className="size-4" />
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="icon"
                disabled={!course.plan}
                onClick={() => {
                  const page = sheet(course);
                  if (page) printPlanSheet(page);
                }}
                aria-label={m.race_plan_print()}
                title={m.race_plan_print()}
                data-race-plan-print
              >
                <Printer className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={remove.isPending}
                onClick={() => remove.mutate(undefined)}
                aria-label={m.race_plan_remove()}
                title={m.race_plan_remove()}
              >
                <Trash2 className="size-4" />
              </Button>
            </>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {!course ? (
          <p className="text-sm text-muted-foreground">{m.race_plan_empty()}</p>
        ) : (
          <>
            <p className="text-sm tabular-nums" data-race-plan-course>
              {courseLine(course)}
            </p>
            <Profile course={course} />
            <CourseMap course={course} />
            {/* A new course brings its own waypoints: the fields start over */}
            <Settings
              key={`${course.distance}-${course.waypoints.length}-${course.targetSeconds}-${course.carbsPerHour}-${course.temperature}-${course.fade}`}
              eventId={event.eventId}
              course={course}
            />
            <Plan event={event} course={course} />
          </>
        )}
      </CardContent>
    </Card>
  );
}
