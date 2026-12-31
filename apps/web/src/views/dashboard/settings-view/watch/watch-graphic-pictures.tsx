import { ReactNode } from 'react';

import { WatchField } from '@openathlete/shared';

import { Dot } from './watch-face-dot';
import { FaceStyle, PLAIN, Point, Size, ZONES } from './watch-face-layout';
import {
  AVERAGE_CLIMB_RATE,
  AVERAGE_SPEED,
  BEST_POWER,
  CLIMBED,
  CLIMB_RATES,
  COLOURS,
  GOALS,
  HEART_RATE_ZONES,
  KILOMETERS,
  LANES,
  LAP_HEART_RATES,
  LAP_LENGTH,
  ROUTE,
  WEATHER,
  history,
} from './watch-graphic-samples';

/*
 * The pictures of GraphicPictures.swift, with the same measures in points:
 * change both together.
 */
type PictureProps = { size: Size; compact: boolean };

function Words({
  children,
  at,
  size = 11,
  fill = '#fff',
  anchor = 'middle',
}: {
  children: string;
  at: Point;
  size?: number;
  fill?: string;
  anchor?: 'start' | 'middle' | 'end';
}) {
  return (
    <text
      x={at.x}
      y={at.y + size * 0.355}
      fontSize={size}
      fontWeight={600}
      fontFamily={PLAIN}
      textAnchor={anchor}
      fill={fill}
    >
      {children}
    </text>
  );
}

const line = (points: Point[]) =>
  points.map(({ x, y }) => `${x},${y}`).join(' ');

function Line({
  points,
  colour,
  compact,
}: {
  points: Point[];
  colour: string;
  compact: boolean;
}) {
  return (
    <polyline
      points={line(points)}
      fill="none"
      stroke={colour}
      strokeWidth={compact ? 1.5 : 2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

function LapHeartRates({ size, compact }: PictureProps) {
  const low = Math.min(...LAP_HEART_RATES);
  const high = Math.max(...LAP_HEART_RATES);
  const valued = !compact && size.height >= 56;
  const below = compact ? 0 : 14;
  const room = size.height - below - (valued ? 13 : 0);
  const slot = size.width / 6;
  return LAP_HEART_RATES.map((rate, i) => {
    const current = i === LAP_HEART_RATES.length - 1;
    const middle = slot * (i + 0.5);
    const height = room * (0.35 + (0.65 * (rate - low)) / (high - low));
    const top = size.height - below - height;
    const zone = HEART_RATE_ZONES.filter((limit) => rate >= limit).length;
    return (
      <g key={i}>
        <rect
          x={middle - slot * 0.4}
          y={top}
          width={slot * 0.8}
          height={height}
          rx={Math.min(3, height / 2)}
          fill={ZONES[zone]}
          opacity={current ? 1 : 0.75}
        />
        {!compact && (
          <Words
            at={{ x: middle, y: size.height - 6 }}
            fill={current ? '#fff' : COLOURS.caption}
          >
            {String(i + 4)}
          </Words>
        )}
        {valued && <Words at={{ x: middle, y: top - 7 }}>{String(rate)}</Words>}
      </g>
    );
  });
}

/** Straight, with the target in its middle quarter */
function Band({
  size,
  compact,
  low,
  high,
  value,
  label,
}: PictureProps & {
  low: number;
  high: number;
  value: number;
  label: (value: number) => string;
}) {
  const labelled = !compact && size.height >= 38;
  const height = Math.min(14, size.height * 0.6);
  const top = labelled ? 5 : (size.height - height) / 2;
  const from = size.width * 0.375;
  const to = size.width * 0.625;
  const share = (value - low) / (high - low);
  const x = Math.max(2, Math.min(size.width - 2, from + (to - from) * share));
  const y = top + height + 12;
  return (
    <>
      <rect
        y={top}
        width={size.width}
        height={height}
        rx={height / 2}
        fill={COLOURS.track}
      />
      <rect
        x={from}
        y={top}
        width={to - from}
        height={height}
        fill={COLOURS.target}
      />
      <rect
        x={x - 2}
        y={top - 5}
        width={4}
        height={height + 10}
        rx={2}
        fill="#fff"
      />
      {labelled && (
        <>
          <Words at={{ x: from + 2, y }} anchor="end">
            {label(low)}
          </Words>
          <Words at={{ x: to - 2, y }} anchor="start">
            {label(high)}
          </Words>
        </>
      )}
    </>
  );
}

function Kilometers({ size, compact }: PictureProps) {
  const gaps = KILOMETERS.map((seconds) => 1000 / AVERAGE_SPEED - seconds);
  const most = Math.max(10, ...gaps.map(Math.abs));
  const numbered = !compact && size.height >= 44;
  const middle = (size.height - (numbered ? 14 : 0)) / 2;
  const slot = size.width / gaps.length;
  const y = size.height - 6;
  return (
    <>
      {gaps.map((gap, i) => {
        const height = Math.max(1.5, ((middle - 1) * Math.abs(gap)) / most);
        return (
          <rect
            key={i}
            x={slot * (i + 0.1)}
            y={gap > 0 ? middle - height : middle}
            width={slot * 0.8}
            height={height}
            rx={Math.min(2, height / 2)}
            fill={gap > 0 ? COLOURS.pace : COLOURS.slow}
          />
        );
      })}
      <rect
        y={middle - 0.5}
        width={size.width}
        height={1}
        fill="#fff"
        opacity={0.6}
      />
      {numbered && (
        <>
          <Words at={{ x: 0, y }} fill={COLOURS.caption} anchor="start">
            km 1
          </Words>
          <Words at={{ x: size.width, y }} fill={COLOURS.caption} anchor="end">
            {`km ${gaps.length}`}
          </Words>
        </>
      )}
    </>
  );
}

function ClimbRates({ size, compact }: PictureProps) {
  const most = Math.max(300, ...CLIMB_RATES);
  const slot = size.width / CLIMB_RATES.length;
  const y = size.height * (1 - AVERAGE_CLIMB_RATE / most);
  return (
    <>
      {CLIMB_RATES.map((rate, i) => {
        const height = Math.max(1.5, (size.height * rate) / most);
        return (
          <rect
            key={i}
            x={slot * (i + 0.1)}
            y={size.height - height}
            width={slot * 0.8}
            height={height}
            rx={2}
            fill={COLOURS.climb}
            opacity={i === CLIMB_RATES.length - 1 ? 1 : 0.55}
          />
        );
      })}
      {!compact && (
        <line
          x2={size.width}
          y1={y}
          y2={y}
          stroke="#fff"
          strokeWidth={1.5}
          strokeDasharray="4 3"
        />
      )}
    </>
  );
}

/** The route's heights with the way so far, over the metres climbed */
function RouteProgress({ size: { width, height }, compact }: PictureProps) {
  const barred = !compact && height >= 40;
  const room = height - (barred ? 14 : 0);
  const low = Math.min(...ROUTE.line);
  const range = Math.max(30, Math.max(...ROUTE.line) - low) * 1.12;
  const step = width / (ROUTE.line.length - 1);
  const points = ROUTE.line.map((altitude, i) => ({
    x: step * i,
    y: room * (1 - (altitude - low) / range - 0.04),
  }));
  const x = (width * ROUTE.done) / ROUTE.total;
  const place = Math.floor(x / step);
  const [before, after] = [points[place], points[place + 1]];
  const y = before.y + (after.y - before.y) * (x / step - place);
  const here = { x, y };
  const walked = [...points.slice(0, place + 1), here];
  const ground = (part: Point[]) =>
    `0,${room} ${line(part)} ${part[part.length - 1].x},${room}`;
  const done = CLIMBED / ROUTE.ascent;
  return (
    <>
      <polygon points={ground(points)} fill="#3b3b3b" />
      <Line points={points} colour="#8f8f8f" compact={compact} />
      <polygon points={ground(walked)} fill={COLOURS.accent} opacity={0.55} />
      <Line points={walked} colour={COLOURS.accent} compact={compact} />
      <Dot at={here} radius={compact ? 2 : 4.5} />
      {barred && (
        <>
          <rect
            y={height - 8}
            width={width}
            height={8}
            rx={4}
            fill={COLOURS.track}
          />
          <rect
            y={height - 8}
            width={width * done}
            height={8}
            rx={4}
            fill={COLOURS.climb}
          />
        </>
      )}
    </>
  );
}

function Waypoints({ size, compact }: PictureProps) {
  const edge = compact ? 3 : 7;
  const width = size.width - 2 * edge;
  const worded = !compact && size.height >= 44;
  const middle = worded ? 24 : size.height / 2;
  const at = (metres: number) => edge + (width * metres) / ROUTE.total;
  const thick = compact ? 4 : 8;
  const bar = { x: edge, y: middle - thick / 2, height: thick, rx: thick / 2 };
  const goal = at(ROUTE.done + ROUTE.next.distance);
  const away = '2.35 km';
  return (
    <>
      <rect {...bar} width={width} fill={COLOURS.track} />
      <rect {...bar} width={at(ROUTE.done) - edge} fill={COLOURS.accent} />
      {[...ROUTE.marks, ROUTE.total].map((metres) => {
        const behind = metres <= ROUTE.done;
        return (
          <circle
            key={metres}
            cx={at(metres)}
            cy={middle}
            r={compact ? 2.5 : 5}
            fill={behind ? COLOURS.accent : '#000'}
            stroke={behind ? COLOURS.accent : '#999'}
            strokeWidth={2}
          />
        );
      })}
      <Dot at={{ x: at(ROUTE.done), y: middle }} radius={compact ? 2 : 4.5} />
      {worded && (
        <Words at={{ x: goal, y: 7 }} size={12.5}>
          {ROUTE.next.name}
        </Words>
      )}
      {worded &&
        (size.height >= 62 ? (
          <>
            <Words at={{ x: goal, y: 42 }} size={12.5}>
              {away}
            </Words>
            <Words
              at={{ x: size.width / 2, y: size.height - 7 }}
              size={12.5}
              fill={COLOURS.time}
            >
              {`Ankunft ${ROUTE.next.arrival}`}
            </Words>
          </>
        ) : (
          <>
            <Words at={{ x: 0, y: size.height - 6 }} anchor="start">
              {away}
            </Words>
            <Words
              at={{ x: size.width, y: size.height - 6 }}
              fill={COLOURS.time}
              anchor="end"
            >
              {`an ${ROUTE.next.arrival}`}
            </Words>
          </>
        ))}
    </>
  );
}

function BestPower({ size, compact }: PictureProps) {
  return BEST_POWER.map(({ name, watts, record }, i) => {
    const colour = watts >= record ? COLOURS.time : COLOURS.power;
    const share = Math.min(1, watts / record);
    if (compact) {
      const slot = size.width / BEST_POWER.length;
      const height = size.height * share;
      return (
        <rect
          key={name}
          x={slot * (i + 0.1)}
          y={size.height - height}
          width={slot * 0.8}
          height={height}
          rx={2}
          fill={colour}
        />
      );
    }
    const row = size.height / BEST_POWER.length;
    const middle = row * (i + 0.5);
    const font = Math.min(13, Math.max(9, row * 0.7));
    const height = Math.min(14, row * 0.62);
    const left = font * 3.6;
    const width = size.width - left - font * 2.8;
    const bar = { x: left, y: middle - height / 2, height, rx: 3 };
    return (
      <g key={name}>
        <Words
          at={{ x: 0, y: middle }}
          size={font}
          fill={COLOURS.caption}
          anchor="start"
        >
          {name}
        </Words>
        <rect {...bar} width={width} fill={COLOURS.track} />
        <rect {...bar} width={width * share} fill={colour} />
        <Words
          at={{ x: size.width, y: middle }}
          size={font}
          fill={watts >= record ? COLOURS.time : '#fff'}
          anchor="end"
        >
          {String(watts)}
        </Words>
      </g>
    );
  });
}

function LapRace({ size, compact }: PictureProps) {
  const worded = !compact && size.height >= 58;
  const row = size.height / 2;
  const caption = worded ? 14 : 0;
  const height = Math.min(17, row - caption - 3);
  return LANES.map(({ name, metres, colour }, i) => {
    const top = row * i;
    const y = top + caption + (row - caption - height) / 2;
    const bar = { y, height, rx: Math.min(3, height / 2) };
    return (
      <g key={name}>
        {worded && (
          <Words
            at={{ x: 0, y: top + 7 }}
            fill={COLOURS.caption}
            anchor="start"
          >
            {name}
          </Words>
        )}
        <rect {...bar} width={size.width} fill={COLOURS.track} />
        <rect
          {...bar}
          width={(size.width * metres) / LAP_LENGTH}
          fill={colour}
        />
        {!compact && height >= 13 && (
          <Words at={{ x: 6, y: y + height / 2 }} anchor="start">
            {`${metres} m`}
          </Words>
        )}
      </g>
    );
  });
}

function Goals({ size, compact }: PictureProps) {
  if (compact || size.height < 80) {
    const row = size.height / GOALS.length;
    const height = Math.max(2, Math.min(12, row - 2));
    return GOALS.map(({ colour, share }, i) => {
      const bar = {
        y: row * (i + 0.5) - height / 2,
        height,
        rx: Math.min(3, height / 2),
      };
      return (
        <g key={colour}>
          <rect {...bar} width={size.width} fill={COLOURS.track} />
          <rect {...bar} width={size.width * share} fill={colour} />
        </g>
      );
    });
  }
  const outer = Math.min(size.height / 2, size.width * 0.27);
  const thick = Math.min(10, outer * 0.19);
  const row = Math.min(32, size.height / GOALS.length);
  return GOALS.map(({ colour, share, words }, i) => {
    const radius = outer - thick / 2 - i * (thick + 3);
    const length = 2 * Math.PI * radius;
    const ring = {
      cx: outer,
      cy: size.height / 2,
      r: radius,
      fill: 'none',
      strokeWidth: thick,
    };
    const x = outer * 2 + 10;
    const middle = size.height / 2 + row * (i - (GOALS.length - 1) / 2);
    return (
      <g key={colour}>
        <circle {...ring} stroke={COLOURS.track} />
        <circle
          {...ring}
          stroke={colour}
          strokeLinecap="round"
          strokeDasharray={`${length * share} ${length}`}
          transform={`rotate(-90 ${outer} ${size.height / 2})`}
        />
        <Words at={{ x, y: middle - 6 }} size={15} fill={colour} anchor="start">
          {`${Math.round(share * 100)} %`}
        </Words>
        <Words
          at={{ x, y: middle + 8 }}
          size={10}
          fill={COLOURS.caption}
          anchor="start"
        >
          {words}
        </Words>
      </g>
    );
  });
}

/** Each on a scale of its own: only whether they drift apart counts */
function PaceAndHeartRate({ size, compact }: PictureProps) {
  const gap = compact ? 1 : 6;
  const height = (size.height - gap) / 2;
  const end = compact ? 3 : 7;
  const inset = compact ? 2 : 6.5;
  const points = history(120);
  const halves = [
    {
      values: points.map((point) => point.heartRate),
      span: 15,
      colour: COLOURS.heartRate,
    },
    {
      values: points.map((point) => point.gradedSpeed),
      span: 0.6,
      colour: COLOURS.pace,
    },
  ];
  return halves.map(({ values, span, colour }, half) => {
    const low = Math.min(...values);
    const high = Math.max(...values);
    const pad = Math.max(0, span - (high - low)) / 2;
    const top = (height + gap) * half;
    const drawn = values.map((value, i) => ({
      x: ((size.width - end) * i) / (values.length - 1),
      y:
        top +
        inset +
        (height - 2 * inset) *
          (1 - (value - low + pad) / (high - low + 2 * pad)),
    }));
    return (
      <g key={colour}>
        <Line points={drawn} colour={colour} compact={compact} />
        <Dot
          at={drawn[drawn.length - 1]}
          radius={compact ? 2 : 4.5}
          fill={colour}
        />
      </g>
    );
  });
}

function Precipitation({ size: { width, height }, compact }: PictureProps) {
  const timed = !compact && height >= 40;
  const room = height - (timed ? 15 : 0);
  const slot = width / WEATHER.quarters.length;
  const most = Math.max(0.5, ...WEATHER.quarters);
  const begins = WEATHER.quarters.findIndex((amount) => amount > 0);
  const y = height - 6;
  return (
    <>
      {WEATHER.quarters.map((amount, i) => {
        const bar = amount > 0 ? Math.max(4, (room * amount) / most) : 2;
        return (
          <rect
            key={i}
            x={slot * (i + 0.08)}
            y={room - bar}
            width={slot * 0.84}
            height={bar}
            rx={Math.min(2, bar / 2)}
            fill={amount > 0 ? COLOURS.snow : '#595959'}
          />
        );
      })}
      {timed && (
        <>
          <Words at={{ x: 0, y }} fill={COLOURS.caption} anchor="start">
            {WEATHER.first}
          </Words>
          <Words at={{ x: slot * (begins + 0.5), y }}>{WEATHER.begins}</Words>
          <Words at={{ x: width, y }} fill={COLOURS.caption} anchor="end">
            {WEATHER.last}
          </Words>
        </>
      )}
    </>
  );
}

/** Where on the route it snows, and how high it freezes */
function WeatherProfile({ size: { width, height }, compact }: PictureProps) {
  const worded = !compact && height >= 70;
  const room = height - (worded ? 16 : 0);
  const top = worded ? 15 : compact ? 0 : 4;
  const low = Math.min(...ROUTE.line);
  const range = Math.max(30, Math.max(...ROUTE.line) - low) * 1.08;
  const y = (altitude: number) =>
    room - (room - top) * ((altitude - low) / range + 0.05);
  const step = width / (ROUTE.line.length - 1);
  const points = ROUTE.line.map((altitude, i) => ({
    x: step * i,
    y: y(altitude),
  }));
  const [from, to] = WEATHER.zone.map(
    (metres) => (width * metres) / ROUTE.total,
  );
  const x = (width * ROUTE.done) / ROUTE.total;
  const place = Math.floor(x / step);
  const [before, after] = [points[place], points[place + 1]];
  const zero = y(WEATHER.freezing);
  return (
    <>
      <polygon
        points={`0,${room} ${line(points)} ${width},${room}`}
        fill="#4d4d4d"
      />
      <rect
        x={from}
        width={to - from}
        height={room}
        fill={COLOURS.snow}
        opacity={0.32}
      />
      <line
        x2={width}
        y1={zero}
        y2={zero}
        stroke={COLOURS.snow}
        strokeWidth={compact ? 1 : 1.5}
        strokeDasharray="4 3"
      />
      <Line points={points} colour="#fff" compact={compact} />
      <Dot
        at={{ x, y: before.y + (after.y - before.y) * (x / step - place) }}
        radius={compact ? 2 : 4.5}
        fill={COLOURS.climb}
      />
      {worded && (
        <>
          <Words at={{ x: from + 4, y: 7 }} fill={COLOURS.snow} anchor="start">
            Schnee
          </Words>
          <Words at={{ x: 2, y: zero - 8 }} fill={COLOURS.snow} anchor="start">
            0°
          </Words>
          <Words
            at={{ x: width / 2, y: height - 6 }}
            size={11.5}
            fill={COLOURS.snow}
          >
            {`Nullgradgrenze ${WEATHER.freezing} m`}
          </Words>
        </>
      )}
    </>
  );
}

/** Its tip points where the wind blows to */
function WindArrow({
  at,
  length,
  fill,
}: {
  at: Point;
  length: number;
  fill: string;
}) {
  return (
    <polygon
      points={line([
        { x: 0, y: -length / 2 },
        { x: length * 0.36, y: length / 2 },
        { x: 0, y: length * 0.26 },
        { x: -length * 0.36, y: length / 2 },
      ])}
      fill={fill}
      transform={`translate(${at.x} ${at.y}) rotate(${WEATHER.windFrom + 180})`}
    />
  );
}

/** Up is where the athlete goes */
function Wind({ size: { width, height }, compact }: PictureProps) {
  if (compact || height < 92)
    return (
      <WindArrow
        at={{ x: width / 2, y: height / 2 }}
        length={Math.min(height, 26)}
        fill={COLOURS.snow}
      />
    );
  const radius = Math.min(width / 2 - 8, (height - 18) / 2 - 8);
  const center = { x: width / 2, y: radius + 8 };
  const at = (degrees: number, distance: number) => ({
    x: center.x + distance * Math.sin((degrees * Math.PI) / 180),
    y: center.y - distance * Math.cos((degrees * Math.PI) / 180),
  });
  const start = at(WEATHER.windFrom - 24, radius);
  const end = at(WEATHER.windFrom + 24, radius);
  const figure = Math.min(44, radius * 0.8);
  const { x } = center;
  return (
    <>
      <circle
        cx={x}
        cy={center.y}
        r={radius}
        fill="none"
        stroke="#404040"
        strokeWidth={8}
      />
      <path
        d={`M${start.x},${start.y} A${radius},${radius} 0 0 1 ${end.x},${end.y}`}
        fill="none"
        stroke={COLOURS.snow}
        strokeWidth={8}
        strokeLinecap="round"
      />
      <polygon
        points={line([
          { x, y: center.y - radius - 6 },
          { x: x - 6, y: center.y - radius + 6 },
          { x: x + 6, y: center.y - radius + 6 },
        ])}
        fill="#fff"
      />
      <WindArrow
        at={at(WEATHER.windFrom, radius - 8)}
        length={22}
        fill="#fff"
      />
      {radius >= 48 && (
        <Words at={{ x, y: center.y - figure * 0.72 }} fill={COLOURS.caption}>
          BÖEN
        </Words>
      )}
      <Words at={center} size={figure}>
        {String(WEATHER.gusts)}
      </Words>
      <Words at={{ x, y: center.y + figure * 0.62 }} fill={COLOURS.caption}>
        km/h
      </Words>
      {radius >= 48 && (
        <Words at={{ x, y: center.y + figure * 0.62 + 14 }}>
          {`Wind ${WEATHER.wind}`}
        </Words>
      )}
      <Words at={{ x, y: height - 7 }} size={13.5} fill={COLOURS.snow}>
        {WEATHER.windWords}
      </Words>
    </>
  );
}

const pace = (speed: number) => {
  const seconds = Math.round(1000 / speed);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

/** None for a field the older pictures draw */
export function GraphicPicture({
  field,
  style,
  ...props
}: PictureProps & { field: WatchField; style: FaceStyle }): ReactNode {
  switch (field) {
    case 'lapHeartRateBars':
      return <LapHeartRates {...props} />;
    case 'paceTarget':
      return (
        <Band
          {...props}
          low={1000 / 300}
          high={1000 / 285}
          value={3.45}
          label={(speed) =>
            style.pace ? pace(speed) : (speed * 3.6).toFixed(1)
          }
        />
      );
    case 'cadenceTarget':
      return (
        <Band {...props} low={170} high={180} value={172} label={String} />
      );
    case 'kilometerBars':
      return <Kilometers {...props} />;
    case 'climbRateBars':
      return <ClimbRates {...props} />;
    case 'routeProgress':
      return <RouteProgress {...props} />;
    case 'routeWaypoints':
      return <Waypoints {...props} />;
    case 'bestPower':
      return <BestPower {...props} />;
    case 'lapRace':
      return <LapRace {...props} />;
    case 'goalRings':
      return <Goals {...props} />;
    case 'paceHeartRate':
      return <PaceAndHeartRate {...props} />;
    case 'precipitationBars':
      return <Precipitation {...props} />;
    case 'weatherProfile':
      return <WeatherProfile {...props} />;
    case 'windCompass':
      return <Wind {...props} />;
    default:
      return null;
  }
}
