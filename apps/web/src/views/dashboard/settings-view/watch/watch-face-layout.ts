import {
  isGraphicWatchField,
  isWatchField,
  watchMapRows,
  watchPageRows,
} from '@openathlete/shared';

import { FACE_VALUES, FaceValue, LABEL_NAMES_UNIT } from './watch-face-values';

export interface Size {
  width: number;
  height: number;
}

/** What the settings change in a cell */
export interface FaceStyle {
  coloured: boolean;
  /** Pace rather than speed, as the sport reads it */
  pace: boolean;
  ngpMinutes: number;
}

/** Digits have no descenders: the part of the font given back above and below */
export const RIM = 0.13;

export const labelSize = ({ height }: Size) =>
  Math.min(16, Math.max(11, height * 0.2));

/** The largest font whose figure fits the cell, by height and by width */
export function valueSize(text: string, cell: Size): number {
  const height = (cell.height - labelSize(cell) * 1.2 - 3) / (1.2 - 2 * RIM);
  const width = [...text].reduce(
    (sum, char) => sum + (':.,'.includes(char) ? 0.3 : 0.64),
    0,
  );
  return Math.max(
    12,
    Math.min(height, (cell.width - 6) / Math.max(width, 1.2)),
  );
}

/** What a field shows with these settings */
export const faceValue = (field: string, style: FaceStyle): FaceValue => {
  if (!isWatchField(field)) return ['ZEIT', '45:35'];
  const { ngpMinutes, pace } = style;
  if (field === 'normalizedGradedPaceRolling')
    return [`NGP Ø ${ngpMinutes} MIN`, '4:47', '/km'];
  // The sample's step is one in watts: its fields go by the measure's name
  if (field === 'stepValue') return ['WATT Ø 3S', '312'];
  if (field === 'stepAverage') return ['R-WATT Ø', '274'];
  if (!pace) {
    if (field === 'paceTrend' || field === 'paceAgainstAverage')
      return ['KM/H', '12.4'];
    if (field === 'lapBars') return ['RUNDEN Ø', '11.4', 'km/h'];
  }
  const [label, text, unit] = FACE_VALUES[field];
  return [label, text, LABEL_NAMES_UNIT.includes(field) ? undefined : unit];
};

/*
 * Whole pages of the watch, laid out as DataPageGrid and MapValuesGrid do
 * there, on the display of an Ultra in points
 */
export const DISPLAY: Size = { width: 205, height: 251 };
/** Between the clock's line and the page dots */
export const PAGE = { x: 2, y: 53.5, width: 201, height: 189.5 };
/** What the display's round corners take from the outer sides of a last row */
const CORNER = 14;
/** Where a field stands on the display */
export type Slot = {
  slot: number;
  x: number;
  y: number;
  size: Size;
  rowFigure?: number;
};

const largestFigure = (texts: string[], cell: Size) =>
  texts.length
    ? Math.max(...texts.map((text) => valueSize(text, cell)))
    : undefined;

/** Where each field of a data page stands, and the lines between the rows */
export function pageSlots(fields: string[], style: FaceStyle) {
  const rows = watchPageRows(fields);
  const weights = rows.map((slots) =>
    slots.length === 1 && isGraphicWatchField(fields[slots[0]])
      ? rows.length === 2
        ? 2
        : 1.8
      : slots.length === 1 && rows[0].length > 1
        ? 1.3
        : 1,
  );
  const unit = PAGE.height / weights.reduce((sum, weight) => sum + weight, 0);
  let y = PAGE.y;
  const lines: number[] = [];
  const slots = rows.flatMap((row, index): Slot[] => {
    const isLast = index === rows.length - 1;
    const isGraphic = row.some((slot) => isGraphicWatchField(fields[slot]));
    const inset = isLast && (row.length > 1 || isGraphic) ? CORNER : 0;
    const bottom = isGraphic && row.length === 1 ? inset : inset / 3;
    const height = unit * weights[index];
    const size = {
      width: (PAGE.width - 2 * inset) / row.length,
      height: height - bottom,
    };
    // A single field at the bottom keeps clear of the corners
    const margin = isLast && row.length === 1 ? CORNER : 0;
    const rowFigure = largestFigure(
      row
        .filter((slot) => !isGraphicWatchField(fields[slot]))
        .map((slot) => faceValue(fields[slot], style)[1]),
      { width: size.width - 2 * margin, height: size.height },
    );
    const top = y;
    y += height;
    if (!isLast) lines.push(y);
    return row.map((slot, column) => ({
      slot,
      x: PAGE.x + inset + column * size.width,
      y: top,
      size,
      rowFigure,
    }));
  });
  return { slots, lines };
}

/** The values beside something else, in one row or two */
export function valueSlots(
  fields: string[],
  area: Size & { x: number; y: number },
) {
  const rows = watchMapRows(fields);
  const height = area.height / rows.length;
  return (style: FaceStyle) =>
    rows.flatMap((row, index): Slot[] => {
      const inset = index === rows.length - 1 ? CORNER : 4;
      const size = { width: (area.width - 2 * inset) / row.length, height };
      const rowFigure = largestFigure(
        row.map((slot) => faceValue(fields[slot], style)[1]),
        size,
      );
      return row.map((slot, column) => ({
        slot,
        x: area.x + inset + column * size.width,
        y: area.y + index * height,
        size,
        rowFigure,
      }));
    });
}
