import { m } from '@/paraglide/messages';
import { cn } from '@/utils/shadcn';
import { ReactNode } from 'react';

import { WatchFieldStyle, WatchPage } from '@openathlete/shared';

import { FaceCell } from './watch-face-cell';
import {
  DISPLAY,
  FaceStyle,
  PAGE,
  Slot,
  pageSlots,
  valueSlots,
} from './watch-face-layout';
import { watchFieldLabel } from './watch-labels';

function Cells({
  fields,
  styles,
  slots,
  style,
}: {
  fields: string[];
  styles?: WatchPage['styles'];
  slots: Slot[];
  style: FaceStyle;
}) {
  return slots.map(({ slot, x, y, size, rowFigure }) => (
    <g key={slot} transform={`translate(${x} ${y})`}>
      <FaceCell
        field={fields[slot]}
        size={size}
        rowFigure={rowFigure}
        style={style}
        look={styles?.[slot]}
      />
    </g>
  ));
}

/** The line of the clock, and the page dots */
function Surroundings({ page = 0 }: { page?: number }) {
  const text = {
    fontWeight: 600,
    fontFamily: '-apple-system, system-ui, sans-serif',
  };
  return (
    <>
      <circle cx={36} cy={27.5} r={5} fill="none" stroke="#ff3b30" />
      <circle cx={36} cy={27.5} r={2.8} fill="#ff3b30" />
      <text x={48} y={31.5} fontSize={11} fill="#98989f" {...text}>
        R9
      </text>
      <text
        x={189}
        y={33}
        fontSize={16}
        fill="#fff"
        textAnchor="end"
        {...text}
        fontWeight={500}
      >
        10:09
      </text>
      {[0, 1, 2, 3, 4].map((dot) => (
        <circle
          key={dot}
          cx={84.5 + dot * 9}
          cy={244.5}
          r={2.5}
          fill="#fff"
          opacity={dot === page ? 1 : 0.4}
        />
      ))}
    </>
  );
}

/** The whole page in small, to recognise it by */
export function WatchPagePicture({
  page,
  style,
  className,
}: {
  page: WatchPage;
  style: FaceStyle;
  className?: string;
}) {
  const { slots, lines } = pageSlots(page, style);
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${DISPLAY.width} ${DISPLAY.height}`}
      className={cn('block', className)}
    >
      <rect {...DISPLAY} rx={44} fill="#000" />
      <Cells {...page} slots={slots} style={style} />
      <Lines at={lines} />
    </svg>
  );
}

const Lines = ({ at }: { at: number[] }) =>
  at.map((y) => (
    <rect
      key={y}
      x={PAGE.x}
      y={y - 0.5}
      width={PAGE.width}
      height={0.5}
      fill="#fff"
      opacity={0.3}
    />
  ));

/**
 * A graphic field at the size it gets in a slot of the page, which decides
 * how the watch draws it
 */
export function WatchFieldPicture({
  field,
  page,
  slot,
  style,
  look,
  className,
}: {
  field: string;
  /** The page as it is; the field takes the slot, which can change the rows */
  page: WatchPage;
  look?: WatchFieldStyle | null;
  slot: number;
  style: FaceStyle;
  className?: string;
}) {
  const fields = page.fields.map((current, i) =>
    i === slot ? field : current,
  );
  const place = pageSlots({ ...page, fields }, style).slots.find(
    (it) => it.slot === slot,
  );
  if (!place) return null;
  const { width, height } = place.size;
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${width} ${height}`}
      className={cn('block', className)}
    >
      <FaceCell field={field} size={place.size} style={style} look={look} />
    </svg>
  );
}

/** The display with a button over each field, which changes it */
function Display({
  fields,
  slots,
  slotName,
  onSelect,
  children,
}: {
  fields: string[];
  slots: Slot[];
  slotName: string;
  onSelect: (slot: number) => void;
  children: ReactNode;
}) {
  const share = (value: number, of: number) => `${(100 * value) / of}%`;
  return (
    <div className="mx-auto w-full max-w-72 rounded-[4.25rem] border-[6px] border-border bg-black">
      <div className="relative overflow-hidden rounded-[3.75rem]">
        <svg
          aria-hidden
          viewBox={`0 0 ${DISPLAY.width} ${DISPLAY.height}`}
          className="block w-full"
        >
          {children}
        </svg>
        {slots.map(({ slot, x, y, size }) => (
          <button
            key={slot}
            type="button"
            // The settings page gives plain buttons a fixed height
            role="button"
            {...{ [slotName]: slot }}
            aria-label={`${m.watch_field_choose()}: ${watchFieldLabel(fields[slot])}`}
            onClick={() => onSelect(slot)}
            className="absolute rounded-lg transition-colors hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-hidden focus-visible:ring-inset"
            style={{
              left: share(x, DISPLAY.width),
              top: share(y, DISPLAY.height),
              width: share(size.width, DISPLAY.width),
              height: share(size.height, DISPLAY.height),
            }}
          />
        ))}
      </div>
    </div>
  );
}

interface PreviewProps {
  fields: string[];
  style: FaceStyle;
  onSelect: (slot: number) => void;
}

/** A data page as on the recording, with sample values */
export function WatchPagePreview({
  page,
  style,
  index,
  onSelect,
}: Omit<PreviewProps, 'fields'> & {
  page: WatchPage;
  /** Which of the pages it is */
  index: number;
}) {
  const { slots, lines } = pageSlots(page, style);
  return (
    <Display
      fields={page.fields}
      slots={slots}
      slotName="data-watch-slot"
      onSelect={onSelect}
    >
      <Surroundings page={index} />
      <Cells {...page} slots={slots} style={style} />
      <Lines at={lines} />
    </Display>
  );
}

/** The map page: the map keeps its size, the values under it share the rest */
export function WatchMapPreview({ fields, style, onSelect }: PreviewProps) {
  const slots = valueSlots(fields, { x: 0, y: 163, width: 205, height: 78 })(
    style,
  );
  return (
    <Display
      fields={fields}
      slots={slots}
      slotName="data-watch-map-slot"
      onSelect={onSelect}
    >
      <svg
        width={205}
        height={161}
        viewBox="0 0 280 218"
        preserveAspectRatio="xMidYMid slice"
      >
        <rect width="280" height="218" fill="#cfe3a4" />
        <g fill="none" stroke="#b98a4e" strokeWidth="1" opacity="0.7">
          <path d="M-5 60C60 30 90 90 150 60S240 20 290 50" />
          <path d="M-5 95C60 65 95 125 155 92S240 55 290 85" />
          <path d="M-5 130C60 100 100 160 160 126S240 90 290 120" />
          <path d="M-5 165C60 135 105 195 165 160S240 125 290 155" />
          <path d="M-5 200C60 170 110 230 170 195S240 160 290 190" />
        </g>
        <path
          d="M235 -5C225 60 250 110 210 225"
          fill="none"
          stroke="#3b6fe0"
          strokeWidth="3"
        />
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M190 -5L165 45L175 80L140 118"
            stroke="#fff"
            strokeWidth="8"
          />
          <path
            d="M190 -5L165 45L175 80L140 118"
            stroke="#f26a00"
            strokeWidth="5"
          />
        </g>
        <circle
          cx="140"
          cy="118"
          r="9"
          fill="#0a6cff"
          stroke="#fff"
          strokeWidth="3"
        />
      </svg>
      <Cells fields={fields} slots={slots} style={style} />
    </Display>
  );
}

/**
 * The page of a planned session's step: what it asks for on top, a sample
 * here, then the values, and the step to come
 */
export function WatchIntervalPreview({
  fields,
  style,
  onSelect,
}: PreviewProps) {
  const slots = valueSlots(fields, { x: 2, y: 94, width: 201, height: 134 })(
    style,
  );
  const text = {
    fontWeight: 600,
    fontFamily: '-apple-system, system-ui, sans-serif',
  };
  return (
    <Display
      fields={fields}
      slots={slots}
      slotName="data-watch-interval-slot"
      onSelect={onSelect}
    >
      <Surroundings />
      <text x={10} y={69} fontSize={14} fill="#ff9500" {...text}>
        Belastung 2/6
      </text>
      <text x={195} y={69} fontSize={14} fill="#fff" textAnchor="end" {...text}>
        309–315 W
      </text>
      <rect x={10} y={79} width={53} height={10} rx={3} fill="#0a2a4d" />
      <rect x={66} y={79} width={72} height={10} rx={3} fill="#0fe070" />
      <rect x={141} y={79} width={54} height={10} rx={3} fill="#4f1512" />
      <rect x={99.5} y={76} width={6} height={16} rx={2.5} fill="#000" />
      <rect x={100.5} y={76} width={4} height={16} rx={2} fill="#fff" />
      <Cells fields={fields} slots={slots} style={style} />
      <text
        x={102.5}
        y={237}
        fontSize={12}
        fill="#b8bfcc"
        textAnchor="middle"
        {...text}
      >
        Danach Erholung 1:30
      </text>
    </Display>
  );
}
