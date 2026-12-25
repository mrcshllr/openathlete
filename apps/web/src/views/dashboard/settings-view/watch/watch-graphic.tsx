import { cn } from '@/utils/shadcn';
import { ReactNode } from 'react';

import { WatchField } from '@openathlete/shared';

/*
 * The graphic fields as the watch draws them (GraphicFields.swift), with the
 * sample values of its own editor (MetricsSnapshot.preview). The colours are
 * those of its display, which is black in either theme of the app.
 */
const ZONES = [
  '#8059e0',
  '#17a1d9',
  '#0a8047',
  '#d18f00',
  '#d62e3d',
  '#e073b8',
];
const ACCENT = '#17a1d9';
const TRACK = '#333333';
const GRADE = ZONES[3];

const HEART_RATE = { limits: [120, 137, 155, 168], value: 152 };
const POWER = { limits: [180, 230, 275, 320, 365], value: 281 };
const ZONE_MINUTES = [3.5, 14.9, 21.4, 5.2, 0.6];
/** Seconds per kilometer of the last laps, then the current one */
const LAPS = [324, 318, 309, 331, 310, 314];
const FIRST_LAP = 4;

const series = (value: (t: number) => number) =>
  Array.from({ length: 60 }, (_, i) => value(i - 59));
const HEART_RATE_TREND = series((t) => 152 + 7 * Math.sin(t / 8) + t * 0.12);
const POWER_TREND = series((t) => 286 + 22 * Math.sin(t / 5));
const PACE_TREND = series((t) => 3.45 + 0.25 * Math.sin(t / 6));
const GRADED_PACE_TREND = series((t) => 3.62 + 0.2 * Math.sin(t / 9));
const TERRAIN = Array.from({ length: 81 }, (_, i) => {
  const x = i / 80;
  return 640 + 70 * Math.sin(x * 7.5) + 25 * Math.sin(x * 15) + x * 110;
});

type Scale = typeof HEART_RATE;
type Box = { width: number; height: number };

const activeZone = ({ limits, value }: Scale) =>
  limits.filter((limit) => value >= limit).length;

function Dot({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <circle cx={x} cy={y} r={r} fill="white" stroke="black" strokeWidth={1.5} />
  );
}

function ZoneStrip({ scale, width, height }: Box & { scale: Scale }) {
  const count = scale.limits.length + 1;
  const active = activeZone(scale);
  const part = (width - (count - 1) * 2) / count;
  return Array.from({ length: count }, (_, zone) => {
    const full = Math.min(9, height);
    const h = zone === active ? full : full * 0.55;
    return (
      <rect
        key={zone}
        x={zone * (part + 2)}
        y={(height - h) / 2}
        width={part}
        height={h}
        rx={1.5}
        fill={ZONES[zone]}
        opacity={zone === active ? 1 : 0.5}
      />
    );
  });
}

function Trend({
  values,
  span,
  scale,
  width,
  height,
}: Box & { values: number[]; span: number; scale?: Scale }) {
  const low = Math.min(...values);
  const high = Math.max(...values);
  // A calm value must not look wild: the scale covers at least `span`
  const pad = Math.max(0, span - (high - low)) / 2 + (high - low) * 0.1;
  const bottom = low - pad;
  const top = high + pad;
  const y = (value: number) => height * (1 - (value - bottom) / (top - bottom));
  const x = (index: number) => ((width - 4) * index) / (values.length - 1);
  const bounds = scale ? [bottom, ...scale.limits, top] : [];
  return (
    <>
      {bounds.slice(1).map((limit, zone) => {
        const from = Math.max(bottom, bounds[zone]);
        const to = Math.min(top, limit);
        return to > from ? (
          <rect
            key={zone}
            y={y(to)}
            width={width}
            height={y(from) - y(to)}
            fill={ZONES[zone]}
            opacity={0.35}
          />
        ) : null;
      })}
      <polyline
        points={values.map((value, i) => `${x(i)},${y(value)}`).join(' ')}
        fill="none"
        stroke="white"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Dot x={width - 4} y={y(values[values.length - 1])} r={3} />
    </>
  );
}

/** A bar from the middle: right is more than the average, left is less */
function Centred({ share, width, height }: Box & { share: number }) {
  const h = Math.min(9, height * 0.6);
  const y = (height - h) / 2;
  return (
    <>
      <rect y={y} width={width} height={h} rx={2} fill={TRACK} />
      <rect
        x={width / 2}
        y={y}
        width={(width / 2) * share}
        height={h}
        rx={1.5}
        fill={ACCENT}
      />
      <rect
        x={width / 2 - 1}
        y={y - 3}
        width={2}
        height={h + 6}
        rx={1}
        fill="white"
      />
    </>
  );
}

function ZoneShares({ width, height }: Box) {
  const total = ZONE_MINUTES.reduce((sum, minutes) => sum + minutes, 0);
  const h = Math.min(9, height);
  return ZONE_MINUTES.map((minutes, zone) => {
    const before = ZONE_MINUTES.slice(0, zone).reduce((a, b) => a + b, 0);
    return (
      <rect
        key={zone}
        x={(width * before) / total}
        y={(height - h) / 2}
        width={Math.max(1, (width * minutes) / total - 1)}
        height={h}
        fill={ZONES[zone]}
      />
    );
  });
}

function Terrain({ width, height }: Box) {
  const low = Math.min(...TERRAIN);
  const range = (Math.max(...TERRAIN) - low) * 1.15;
  const points = TERRAIN.map((altitude, i) => ({
    x: ((width - 4) * i) / (TERRAIN.length - 1),
    y: height - 1 - (height - 5) * ((altitude - low) / range + 0.05),
  }));
  const line = points.map(({ x, y }) => `${x},${y}`).join(' ');
  const end = points[points.length - 1];
  return (
    <>
      <polygon
        points={`0,${height} ${line} ${end.x},${height}`}
        fill={ACCENT}
        opacity={0.35}
      />
      <polyline
        points={line}
        fill="none"
        stroke={ACCENT}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <Dot x={end.x} y={end.y} r={3} />
    </>
  );
}

/** Higher is faster; the current lap in colour */
function Laps({ width, height, numbers }: Box & { numbers?: boolean }) {
  const slowest = Math.max(...LAPS);
  const fastest = Math.min(...LAPS);
  const slot = width / LAPS.length;
  const room = height - (numbers ? 10 : 0);
  return LAPS.map((seconds, i) => {
    const current = i === LAPS.length - 1;
    const h =
      room * (0.35 + (0.65 * (slowest - seconds)) / (slowest - fastest));
    return (
      <g key={i}>
        <rect
          x={slot * (i + 0.1)}
          y={room - h}
          width={slot * 0.8}
          height={h}
          rx={1.5}
          fill={current ? ACCENT : '#5e5e5e'}
        />
        {numbers && (
          <text
            x={slot * (i + 0.5)}
            y={height - 1}
            fontSize={8}
            fontWeight={600}
            textAnchor="middle"
            fill="white"
            opacity={current ? 1 : 0.8}
          >
            {FIRST_LAP + i}
          </text>
        )}
      </g>
    );
  });
}

function Progress({ share, width, height }: Box & { share: number }) {
  const h = Math.min(9, height);
  const y = (height - h) / 2;
  return (
    <>
      <rect y={y} width={width} height={h} rx={h / 2} fill={TRACK} />
      <rect y={y} width={width * share} height={h} rx={h / 2} fill={ACCENT} />
    </>
  );
}

function ZoneArc({ scale, width, height }: Box & { scale: Scale }) {
  const { limits, value } = scale;
  const count = limits.length + 1;
  const active = activeZone(scale);
  const center = { x: width / 2, y: height - 2 };
  const radius = height - 9;
  const at = (share: number) => ({
    x: center.x - radius * Math.cos(Math.PI * share),
    y: center.y - radius * Math.sin(Math.PI * share),
  });
  // Each zone has the same length, the value its place inside its zone
  const within =
    (value - limits[active - 1]) / (limits[active] - limits[active - 1]);
  const dot = at((active + within) / count);
  return (
    <>
      {Array.from({ length: count }, (_, zone) => {
        const from = at((zone + 0.05) / count);
        const to = at((zone + 0.95) / count);
        return (
          <path
            key={zone}
            d={`M${from.x},${from.y} A${radius},${radius} 0 0 1 ${to.x},${to.y}`}
            fill="none"
            stroke={ZONES[zone]}
            strokeWidth={zone === active ? 8 : 5}
            opacity={zone === active ? 1 : 0.5}
          />
        );
      })}
      <Dot x={dot.x} y={dot.y} r={4} />
      <Figure x={center.x} y={center.y - 2}>
        {value}
      </Figure>
    </>
  );
}

function ZoneRows({ width, height }: Box) {
  const longest = Math.max(...ZONE_MINUTES);
  const row = height / ZONE_MINUTES.length;
  const active = activeZone(HEART_RATE);
  return ZONE_MINUTES.map((minutes, zone) => {
    const y = height - (zone + 0.5) * row;
    const h = row * (zone === active ? 0.75 : 0.5);
    return (
      <g key={zone}>
        <text x={0} y={y + 3} fontSize={8} fontWeight={600} fill="white">
          Z{zone + 1}
        </text>
        <rect
          x={14}
          y={y - h / 2}
          width={Math.max(2, ((width - 14) * minutes) / longest)}
          height={h}
          rx={1}
          fill={ZONES[zone]}
        />
      </g>
    );
  });
}

function Figure({
  x,
  y,
  children,
}: {
  x: number;
  y: number;
  children: ReactNode;
}) {
  return (
    <text
      x={x}
      y={y}
      fontSize={21}
      fontWeight={600}
      textAnchor="middle"
      fill="white"
      className="tabular-nums"
    >
      {children}
    </text>
  );
}

type Graphic = {
  /** The figure above the picture */
  figure: string;
  picture: (box: Box) => ReactNode;
  /** In a whole row, where the picture leads and fills the field */
  whole?: (box: Box) => ReactNode;
};

const GRAPHICS: Partial<Record<WatchField, Graphic>> = {
  heartRateZoneArc: {
    figure: '152',
    picture: (box) => <ZoneStrip {...box} scale={HEART_RATE} />,
    whole: (box) => <ZoneArc {...box} scale={HEART_RATE} />,
  },
  powerZoneArc: {
    figure: '281',
    picture: (box) => <ZoneStrip {...box} scale={POWER} />,
    whole: (box) => <ZoneArc {...box} scale={POWER} />,
  },
  heartRateTrend: {
    figure: '152',
    picture: (box) => (
      <Trend {...box} values={HEART_RATE_TREND} span={20} scale={HEART_RATE} />
    ),
  },
  powerTrend: {
    figure: '281',
    picture: (box) => (
      <Trend {...box} values={POWER_TREND} span={60} scale={POWER} />
    ),
  },
  paceTrend: {
    figure: '4:50',
    picture: (box) => <Trend {...box} values={PACE_TREND} span={0.5} />,
  },
  gradedPaceTrend: {
    figure: '4:36',
    picture: (box) => <Trend {...box} values={GRADED_PACE_TREND} span={0.5} />,
  },
  paceAgainstAverage: {
    figure: '4:50',
    picture: (box) => <Centred {...box} share={0.77} />,
  },
  cadenceBand: {
    figure: '172',
    picture: (box) => <Centred {...box} share={0.4} />,
  },
  timeInZones: {
    figure: 'Z3',
    picture: (box) => <ZoneShares {...box} />,
    whole: (box) => <ZoneRows {...box} />,
  },
  altitudeProfile: {
    figure: '812',
    picture: (box) => <Terrain {...box} />,
    whole: (box) => <Terrain {...box} />,
  },
  lapBars: {
    figure: '5:14',
    picture: (box) => <Laps {...box} />,
    whole: (box) => <Laps {...box} numbers />,
  },
  lapProgress: {
    figure: '905',
    picture: (box) => <Progress {...box} share={0.905} />,
  },
  gradeSlope: {
    figure: '6 %',
    picture: ({ width, height }) => (
      // 12 % would fill the height
      <polygon
        points={`0,${height} ${width},${height} ${width},${height / 2}`}
        fill={GRADE}
      />
    ),
  },
};

const WIDTH = 104;
const HEIGHT = 52;
const PICTURE = { width: WIDTH, height: 24 };

/** A small picture of a graphic field, or nothing for a plain figure */
export function WatchGraphic({
  field,
  halfRow,
  className,
}: {
  field: string;
  /** Beside another field, the watch draws a strip under the figure */
  halfRow?: boolean;
  className?: string;
}) {
  const graphic = GRAPHICS[field as WatchField];
  if (!graphic) return null;
  return (
    <svg
      aria-hidden
      data-watch-graphic={field}
      viewBox={`-3 -1 ${WIDTH + 6} ${HEIGHT + 2}`}
      className={cn('block', className)}
    >
      {graphic.whole && !halfRow ? (
        graphic.whole({ width: WIDTH, height: HEIGHT })
      ) : (
        <>
          <Figure x={WIDTH / 2} y={19}>
            {graphic.figure}
          </Figure>
          <g transform={`translate(0 ${HEIGHT - PICTURE.height})`}>
            {graphic.picture(PICTURE)}
          </g>
        </>
      )}
    </svg>
  );
}
