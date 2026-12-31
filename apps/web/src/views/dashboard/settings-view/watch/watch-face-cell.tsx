import { ReactNode } from 'react';

import {
  WATCH_FIELDS,
  WatchField,
  WatchFieldCategory,
  isGraphicWatchField,
  isWatchField,
} from '@openathlete/shared';

import {
  FaceStyle,
  RIM,
  Size,
  faceValue,
  labelSize,
  valueSize,
} from './watch-face-layout';
import { FaceValue } from './watch-face-values';

/*
 * The cells of a data page as the watch draws them: FieldCell in
 * WorkoutView.swift and GraphicCell in GraphicFields.swift, with the same
 * measures in points and the same sample values. A change on the watch
 * belongs here too, or the previews show what the recording does not.
 */
type Point = { x: number; y: number };

const ZONES = [
  '#8059e0',
  '#17a1d9',
  '#0a8047',
  '#d18f00',
  '#d63140',
  '#e073b8',
  '#bfbfc7',
];
const ACCENT = '#17a1d9';
const TRACK = '#333';

const HEART_RATE = { limits: [120, 137, 155, 168], value: 152 };
const POWER = { limits: [180, 230, 275, 320, 365, 450], value: 281 };
const ZONE_SECONDS = [210, 894, 1284, 312, 35];
/** Seconds per kilometer of the last laps, then the current one */
const LAPS = [324, 318, 309, 331, 310, 1000 / 3.18];
const FIRST_LAP = 4;
const LAP_GOAL = 1000;

const series = (value: (t: number) => number) =>
  Array.from({ length: 60 }, (_, i) => value(i - 59));
const TRENDS = {
  heartRateTrend: {
    values: series((t) => 152 + 7 * Math.sin(t / 8) + t * 0.12),
    span: 20,
    limits: HEART_RATE.limits,
  },
  powerTrend: {
    values: series((t) => 286 + 22 * Math.sin(t / 5)),
    span: 60,
    limits: POWER.limits,
  },
  paceTrend: {
    values: series((t) => 3.45 + 0.25 * Math.sin(t / 6)),
    span: 0.5,
    limits: [],
  },
  gradedPaceTrend: {
    values: series((t) => 3.62 + 0.2 * Math.sin(t / 9)),
    span: 0.5,
    limits: [],
  },
};
const TERRAIN = Array.from({ length: 81 }, (_, i) => {
  const x = i / 80;
  return 640 + 70 * Math.sin(x * 7.5) + 25 * Math.sin(x * 15) + x * 110;
});

type Scale = typeof HEART_RATE;
const activeZone = ({ limits, value }: Scale) =>
  limits.filter((limit) => value >= limit).length;

// MARK: text

const WIDTHS: Record<string, number> = {
  ' ': 0.27,
  '.': 0.3,
  ':': 0.3,
  ',': 0.3,
  '/': 0.35,
  '-': 0.45,
  I: 0.29,
  J: 0.56,
  M: 0.9,
  W: 0.98,
  m: 0.88,
  Ø: 0.78,
};
/** Close to the system font's width in its semibold weight, in font sizes */
const textWidth = (text: string) =>
  [...text].reduce(
    (sum, char) => sum + (WIDTHS[char] ?? (/[a-z]/.test(char) ? 0.56 : 0.67)),
    0,
  );
/** The system font on Apple devices, whose rounded cut is the watch's */
const ROUNDED = 'ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
const PLAIN = '-apple-system, system-ui, sans-serif';
/** A line of text, and its baseline, in font sizes */
const LINE = 1.19;
const BASELINE = 0.95;
/** Shrinks to the room it has, as the watch's texts do */
const fit = (text: string, size: number, room: number, least: number) =>
  size * Math.max(least, Math.min(1, room / (textWidth(text) * size)));

function Figure({
  text,
  size,
  at,
  fill,
}: {
  text: string;
  size: number;
  /** The middle of the digits */
  at: Point;
  fill: string;
}) {
  return (
    <text
      x={at.x}
      y={at.y + size * 0.355}
      fontSize={size}
      fontWeight={600}
      fontFamily={ROUNDED}
      textAnchor="middle"
      fill={fill}
      style={{ fontVariantNumeric: 'tabular-nums' }}
    >
      {text}
    </text>
  );
}

// MARK: values

/** The colour of the quantity (DataField.tint) */
function tint(field: string, { coloured }: FaceStyle): string {
  if (!coloured || !isWatchField(field)) return '#fff';
  const groups: readonly WatchFieldCategory[] = WATCH_FIELDS[field];
  if (groups.includes('heartRate')) return '#ff6b66';
  if (groups.includes('power')) return '#c79cff';
  if (groups.includes('altitude')) return '#5ed48a';
  if (
    groups.includes('pace') ||
    groups.includes('speed') ||
    field === 'lapBars'
  )
    return '#4fc2f0';
  if (field !== 'stepRemaining' && groups.includes('time')) return '#ffd140';
  return '#fff';
}

// MARK: cells

/** One field of a page in its cell, whose corner is the origin */
export function FaceCell({
  field,
  size,
  rowFigure,
  style,
}: {
  field: string;
  size: Size;
  /** The font size of the row's largest figure, for level labels */
  rowFigure?: number;
  style: FaceStyle;
}) {
  if (!isGraphicWatchField(field))
    return (
      <PlainCell
        value={faceValue(field, style)}
        size={size}
        rowFigure={rowFigure}
        fill={tint(field, style)}
      />
    );
  const graphic = { field: field as WatchField, size, style };
  return (
    <g data-watch-graphic={field}>
      {size.width >= 140 && size.height >= 64 ? (
        <LargeGraphic {...graphic} />
      ) : (
        <CompactGraphic {...graphic} />
      )}
    </g>
  );
}

function PlainCell({
  value: [label, text, unit],
  size,
  rowFigure,
  fill,
  below = 0,
}: {
  value: FaceValue;
  size: Size;
  rowFigure?: number;
  fill: string;
  /** Room for something under the figure */
  below?: number;
}) {
  const cell = { width: size.width, height: size.height - below };
  const figure = Math.min(valueSize(text, cell), rowFigure ?? Infinity);
  const name = labelSize(cell);
  const figureHeight = Math.max(rowFigure ?? 0, figure) * (1.2 - 2 * RIM);
  const top = (cell.height - name * LINE - figureHeight) / 2;
  const caption = unit ? `${label} ${unit}` : label;
  const room = size.width - 6 - (size.width < 75 ? 0 : 10);
  return (
    <>
      <text
        x={size.width / 2}
        y={top + name * BASELINE}
        fontSize={fit(caption, name, room, 0.6)}
        fontFamily={PLAIN}
        textAnchor="middle"
        fill="#fff"
      >
        <tspan fontWeight={600} fillOpacity={0.8}>
          {label}
        </tspan>
        {unit && <tspan fillOpacity={0.6}> {unit}</tspan>}
      </text>
      <Figure
        text={text}
        size={figure}
        at={{
          x: size.width / 2,
          y: top + name * LINE + figureHeight / 2,
        }}
        fill={fill}
      />
    </>
  );
}

interface GraphicProps {
  field: WatchField;
  size: Size;
  style: FaceStyle;
}

const withZone = (field: WatchField, label: string) =>
  field === 'heartRateZoneArc'
    ? `${label} Z${activeZone(HEART_RATE) + 1}`
    : field === 'powerZoneArc'
      ? `${label} Z${activeZone(POWER) + 1}`
      : label;

/** Half a row, or a low one: a strip under the figure */
function CompactGraphic({ field, size, style }: GraphicProps) {
  const strip = Math.max(11, size.height * 0.24);
  const figure = { width: size.width, height: size.height - strip - 6 };
  const [label, text, unit] = faceValue(field, style);
  const isArc = field === 'heartRateZoneArc' || field === 'powerZoneArc';
  const width = size.width * 0.66;
  // The figure's cell is as high as its label and digits, and the two and the
  // strip stand in the middle together
  const digits = valueSize('0', figure);
  const used = labelSize(figure) * LINE + digits * (1.2 - 2 * RIM) + 2 + strip;
  const top = (size.height - used) / 2;
  return (
    <>
      <g transform={`translate(0 ${top})`}>
        <PlainCell
          value={[withZone(field, label), text, isArc ? undefined : unit]}
          size={{ width: size.width, height: figure.height }}
          rowFigure={digits}
          fill={tint(field, style)}
          below={figure.height - (used - 2 - strip)}
        />
      </g>
      <g
        transform={`translate(${(size.width - width) / 2} ${top + used - strip})`}
      >
        <Picture
          field={field}
          size={{ width, height: strip }}
          style={style}
          compact
        />
      </g>
    </>
  );
}

const headerSize = ({ height }: Size) =>
  Math.min(15, Math.max(11, height * 0.12));

function Header({
  name,
  trailing,
  size,
  width,
}: {
  name: string;
  trailing: string;
  size: number;
  width: number;
}) {
  const font = fit(`${name} ${trailing}`, size, width - 7, 0.7);
  const text = {
    y: size * BASELINE,
    fontSize: font,
    fontWeight: 600,
    fontFamily: PLAIN,
    fill: '#fff',
  };
  return (
    <>
      <text {...text} fillOpacity={0.8}>
        {name}
      </text>
      <text {...text} x={width} textAnchor="end">
        {trailing}
      </text>
    </>
  );
}

/** A whole row: the picture leads */
function LargeGraphic({ field, size, style }: GraphicProps) {
  const [label, text, unit] = faceValue(field, style);
  const fill = tint(field, style);
  if (field === 'heartRateZoneArc' || field === 'powerZoneArc')
    return (
      <ZoneArc
        scale={field === 'powerZoneArc' ? POWER : HEART_RATE}
        name={withZone(field, label)}
        text={text}
        size={size}
        fill={fill}
      />
    );
  if (field === 'timeInZones' && size.height >= 110)
    return <ZoneRows size={size} name={label} />;
  const font = headerSize(size);
  const width = size.width - 8;
  const leads = ['timeInZones', 'altitudeProfile', 'lapBars'].includes(field);
  if (leads) {
    const top = font * LINE + 4;
    return (
      <g transform="translate(4 4)">
        <Header
          name={label}
          trailing={[text, unit].filter(Boolean).join(' ')}
          size={font}
          width={width}
        />
        <g transform={`translate(0 ${top})`}>
          <Picture
            field={field}
            size={{ width, height: size.height - 8 - top }}
            style={style}
          />
        </g>
      </g>
    );
  }
  const chart = size.height * 0.36;
  const rest = size.height - chart - font * 1.2 - 14;
  const figure = Math.max(
    14,
    Math.min(rest / 0.94, valueSize(text, { width, height: 1000 })),
  );
  const top = (size.height - font * LINE - rest - chart - 4) / 2;
  return (
    <g transform={`translate(4 ${top})`}>
      <Header
        name={label}
        trailing={note(field, style) ?? unit ?? ''}
        size={font}
        width={width}
      />
      <Figure
        text={text}
        size={figure}
        at={{ x: width / 2, y: font * LINE + 2 + rest / 2 }}
        fill={fill}
      />
      <g transform={`translate(0 ${font * LINE + rest + 4})`}>
        <Picture field={field} size={{ width, height: chart }} style={style} />
      </g>
    </g>
  );
}

/** What the picture compares with, in the watch's words */
function note(field: WatchField, { pace }: FaceStyle): string | undefined {
  switch (field) {
    case 'paceAgainstAverage':
      return pace ? '35 s schneller' : '+1.3 zu Ø';
    case 'heartRateTrend':
    case 'paceTrend':
    case 'gradedPaceTrend':
    case 'powerTrend':
      return '5 min';
    case 'lapProgress':
      return `m von ${LAP_GOAL}`;
    case 'cadenceBand':
      return 'Ø 168';
    default:
      return undefined;
  }
}

// MARK: pictures

function Picture({
  field,
  size,
  style,
  compact = false,
}: GraphicProps & { compact?: boolean }): ReactNode {
  switch (field) {
    case 'heartRateZoneArc':
      return <ZoneStrip size={size} scale={HEART_RATE} />;
    case 'powerZoneArc':
      return <ZoneStrip size={size} scale={POWER} />;
    case 'heartRateTrend':
    case 'powerTrend':
    case 'paceTrend':
    case 'gradedPaceTrend':
      return <Trend size={size} compact={compact} {...TRENDS[field]} />;
    case 'paceAgainstAverage':
      return <Centred size={size} share={style.pace ? 0.77 : 0.17} />;
    case 'cadenceBand':
      // 10 steps a minute off the average reach the end of the scale
      return <Centred size={size} share={0.4} />;
    case 'timeInZones':
      return <ZoneShares size={size} />;
    case 'altitudeProfile':
      return <Terrain size={size} />;
    case 'lapBars':
      return <Laps size={size} compact={compact} />;
    case 'lapProgress':
      return <Progress size={size} share={905 / LAP_GOAL} />;
    case 'gradeSlope':
      return <Slope size={size} />;
    default:
      return null;
  }
}

function Dot({ at, radius }: { at: Point; radius: number }) {
  return (
    <>
      <circle cx={at.x} cy={at.y} r={radius + 2} fill="#000" />
      <circle cx={at.x} cy={at.y} r={radius} fill="#fff" />
    </>
  );
}

function ZoneArc({
  scale,
  name,
  text,
  size,
  fill,
}: {
  scale: Scale;
  name: string;
  text: string;
  size: Size;
  fill: string;
}) {
  const { limits, value } = scale;
  const radius = Math.max(20, Math.min(size.width / 2 - 8, size.height - 16));
  const center = { x: size.width / 2, y: size.height - 4 };
  const count = limits.length + 1;
  const active = activeZone(scale);
  const at = (share: number): Point => ({
    x: center.x - radius * Math.cos(Math.PI * share),
    y: center.y - radius * Math.sin(Math.PI * share),
  });
  // Each zone is as long as the others, the value stands inside its own
  const within =
    (value - limits[active - 1]) / (limits[active] - limits[active - 1]);
  const gap = 1.5 / 180;
  const figure = valueSize(text, { width: radius * 1.45, height: radius });
  const nameSize = Math.max(11, radius * 0.2);
  return (
    <>
      {Array.from({ length: count }, (_, zone) => {
        const from = at(zone / count + gap);
        const to = at((zone + 1) / count - gap);
        return (
          <path
            key={zone}
            d={`M${from.x},${from.y} A${radius},${radius} 0 0 1 ${to.x},${to.y}`}
            fill="none"
            stroke={ZONES[zone]}
            strokeWidth={zone === active ? 12 : 7}
            opacity={zone === active ? 1 : 0.5}
          />
        );
      })}
      <Dot at={at((active + within) / count)} radius={6} />
      <Figure
        text={text}
        size={figure}
        at={{ x: center.x, y: size.height - nameSize * LINE - figure * 0.47 }}
        fill={fill}
      />
      <text
        x={center.x}
        y={size.height - nameSize * (LINE - BASELINE)}
        fontSize={nameSize}
        fontWeight={600}
        fontFamily={PLAIN}
        textAnchor="middle"
        fill="#fff"
        fillOpacity={0.8}
      >
        {name}
      </text>
    </>
  );
}

const duration = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

function ZoneRows({ size, name }: { size: Size; name: string }) {
  const label = headerSize(size);
  const count = ZONE_SECONDS.length;
  const row = (size.height - label * 1.2 - 12) / count;
  const font = Math.min(20, Math.max(10, row * 0.6));
  const width = size.width - 16;
  const longest = Math.max(...ZONE_SECONDS);
  const active = activeZone(HEART_RATE);
  const bar = { x: font * 1.5 + 6, width: width - font * 4.7 - 12 };
  const top = (size.height - label * LINE - row * count) / 2;
  return (
    <g transform={`translate(8 ${top})`}>
      <Header
        name={name}
        trailing={`PULS ${HEART_RATE.value}`}
        size={label}
        width={width}
      />
      {ZONE_SECONDS.map((seconds, zone) => {
        const middle = label * LINE + (count - zone - 0.5) * row;
        const height = row * (zone === active ? 0.62 : 0.42);
        const text = {
          y: middle + font * 0.355,
          fontSize: font,
          fontWeight: 600,
          fontFamily: ROUNDED,
          fill: '#fff',
        };
        return (
          <g key={zone}>
            <text {...text} fillOpacity={zone === active ? 1 : 0.8}>
              Z{zone + 1}
            </text>
            <rect
              x={bar.x}
              y={middle - height / 2}
              width={Math.max(3, (bar.width * seconds) / longest)}
              height={height}
              rx={2}
              fill={ZONES[zone]}
            />
            <text {...text} x={width} textAnchor="end">
              {duration(seconds)}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function ZoneStrip({ size, scale }: { size: Size; scale: Scale }) {
  const count = scale.limits.length + 1;
  const active = activeZone(scale);
  const width = (size.width - (count - 1) * 2) / count;
  const full = Math.min(12, size.height);
  return Array.from({ length: count }, (_, zone) => {
    const height = zone === active ? full : full * 0.55;
    return (
      <rect
        key={zone}
        x={zone * (width + 2)}
        y={(size.height - height) / 2}
        width={width}
        height={height}
        rx={2}
        fill={ZONES[zone]}
        opacity={zone === active ? 1 : 0.5}
      />
    );
  });
}

function Trend({
  size: { width, height },
  values,
  span,
  limits,
  compact,
}: {
  size: Size;
  values: number[];
  span: number;
  /** Where the zones behind the line begin */
  limits: number[];
  compact: boolean;
}) {
  const low = Math.min(...values);
  const high = Math.max(...values);
  // A calm value must not look wild: the scale covers at least `span`
  const pad = Math.max(0, span - (high - low)) / 2 + (high - low) * 0.1;
  const bottom = low - pad;
  const top = high + pad;
  const y = (value: number) => height * (1 - (value - bottom) / (top - bottom));
  const end = compact ? 3 : 8;
  const x = (index: number) => ((width - end) * index) / 59;
  const bounds = limits.length && !compact ? [bottom, ...limits, top] : [];
  return (
    <>
      {bounds.slice(1).map((limit, zone) => {
        const from = Math.max(bottom, bounds[zone]);
        const to = Math.min(top, limit);
        return to > from ? (
          <rect
            key={zone}
            y={y(to) + 0.5}
            width={width}
            height={Math.max(0, y(from) - y(to) - 1)}
            fill={ZONES[zone]}
            opacity={0.35}
          />
        ) : null;
      })}
      <polyline
        points={values.map((value, i) => `${x(i)},${y(value)}`).join(' ')}
        fill="none"
        stroke="#fff"
        strokeWidth={compact ? 1.5 : 2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Dot
        at={{ x: x(59), y: y(values[values.length - 1]) }}
        radius={compact ? 2 : 4.5}
      />
    </>
  );
}

/** A bar from the middle: right is more than the average, left is less */
function Centred({ size, share }: { size: Size; share: number }) {
  const height = Math.min(14, size.height * 0.6);
  const top = (size.height - height) / 2;
  const middle = size.width / 2;
  const tall = Math.min(size.height, height + 10);
  return (
    <>
      <rect y={top} width={size.width} height={height} rx={3} fill={TRACK} />
      <rect
        x={middle}
        y={top}
        width={middle * share}
        height={height}
        rx={2}
        fill={ACCENT}
      />
      <rect
        x={middle - 1.5}
        y={(size.height - tall) / 2}
        width={3}
        height={tall}
        rx={1.5}
        fill="#fff"
      />
    </>
  );
}

function ZoneShares({ size }: { size: Size }) {
  const total = ZONE_SECONDS.reduce((sum, seconds) => sum + seconds, 0);
  const height = Math.min(12, size.height);
  return ZONE_SECONDS.map((seconds, zone) => {
    const before = ZONE_SECONDS.slice(0, zone).reduce((a, b) => a + b, 0);
    return (
      <rect
        key={zone}
        x={(size.width * before) / total}
        y={(size.height - height) / 2}
        width={Math.max(1, (size.width * seconds) / total - 1)}
        height={height}
        fill={ZONES[zone]}
      />
    );
  });
}

function Terrain({ size: { width, height } }: { size: Size }) {
  const low = Math.min(...TERRAIN);
  const range = Math.max(30, Math.max(...TERRAIN) - low) * 1.15;
  const large = height > 24;
  const end = large ? 6 : 3;
  const margin = large ? 7 : 3;
  const points = TERRAIN.map((altitude, i) => ({
    x: ((width - end) * i) / (TERRAIN.length - 1),
    y: height - 1 - (height - margin) * ((altitude - low) / range + 0.05),
  }));
  const line = points.map(({ x, y }) => `${x},${y}`).join(' ');
  const last = points[points.length - 1];
  return (
    <>
      <polygon
        points={`0,${height} ${line} ${last.x},${height}`}
        fill={ACCENT}
        opacity={0.35}
      />
      <polyline
        points={line}
        fill="none"
        stroke={ACCENT}
        strokeWidth={large ? 2.5 : 1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Dot at={last} radius={large ? 4.5 : 2} />
    </>
  );
}

/** Higher is faster; the current lap in colour */
function Laps({ size, compact }: { size: Size; compact: boolean }) {
  const speeds = LAPS.map((seconds) => 1000 / seconds);
  const low = Math.min(...speeds);
  const high = Math.max(...speeds);
  const numbers = compact ? 0 : 15;
  const slot = size.width / LAPS.length;
  const room = size.height - numbers;
  return speeds.map((speed, i) => {
    const current = i === speeds.length - 1;
    const middle = slot * (i + 0.5);
    const height = room * (0.35 + (0.65 * (speed - low)) / (high - low));
    return (
      <g key={i}>
        <rect
          x={middle - slot * 0.4}
          y={room - height}
          width={slot * 0.8}
          height={height}
          rx={compact ? 1 : 3}
          fill={current ? ACCENT : '#5e5e5e'}
        />
        {!compact && (
          <text
            x={middle}
            y={size.height - 2}
            fontSize={12}
            fontWeight={600}
            fontFamily={PLAIN}
            textAnchor="middle"
            fill={current ? '#fff' : '#ccc'}
          >
            {FIRST_LAP + i}
          </text>
        )}
      </g>
    );
  });
}

function Progress({ size, share }: { size: Size; share: number }) {
  const height = Math.min(14, size.height);
  const top = (size.height - height) / 2;
  const bar = { y: top, height, rx: height / 2 };
  return (
    <>
      <rect {...bar} width={size.width} fill={TRACK} />
      <rect {...bar} width={size.width * share} fill={ACCENT} />
    </>
  );
}

/** The ground as it rises to the right; 12 % fills the height */
function Slope({ size: { width, height } }: { size: Size }) {
  const rise = height * (6 / 12);
  return (
    <polygon
      points={`0,${height} ${width},${height} ${width},${height - rise}`}
      fill={ZONES[3]}
    />
  );
}
