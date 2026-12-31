import { arrayMove } from '@dnd-kit/sortable';

import {
  WatchFieldStyle,
  WatchPage,
  WatchPageRow,
  WatchRowHeight,
  editableWatchPageRows,
} from '@openathlete/shared';

type Look = WatchFieldStyle | null;
type Cell = { field: string; look: Look };
export type PageRow = { height: WatchRowHeight; cells: Cell[] };

/** What a new cell shows: the first of these the page does not have yet */
const NEW_FIELDS = [
  'time',
  'distance',
  'heartRate',
  'pace',
  'ascent',
  'averagePace',
  'lapTime',
  'clock',
];

/** The page as rows of cells, to change it */
export function pageRows(page: WatchPage): PageRow[] {
  let next = 0;
  return editableWatchPageRows(page).map(({ count, height }) => ({
    height,
    cells: page.fields.slice(next, (next += count)).map((field, i) => ({
      field,
      look: page.styles?.[next - count + i] ?? null,
    })),
  }));
}

/** Only what says something: an empty look is none */
function tidy(look: Look): Look {
  const entries = Object.entries(look ?? {}).filter(
    ([, value]) => value !== undefined,
  );
  return entries.length ? Object.fromEntries(entries) : null;
}

function withLooks(page: WatchPage, looks: Look[]): WatchPage {
  const { styles: _, ...rest } = page;
  const styles = looks.map(tidy);
  return styles.some(Boolean) ? { ...rest, styles } : rest;
}

function fromRows(rows: PageRow[]): WatchPage {
  const cells = rows.flatMap((row) => row.cells);
  return withLooks(
    {
      fields: cells.map((cell) => cell.field),
      rows: rows.map((row): WatchPageRow => ({
        count: row.cells.length,
        height: row.height,
      })),
    },
    cells.map((cell) => cell.look),
  );
}

const newCell = (rows: PageRow[]): Cell => {
  const used = rows.flatMap((row) => row.cells.map((cell) => cell.field));
  return {
    field: NEW_FIELDS.find((field) => !used.includes(field)) ?? 'time',
    look: null,
  };
};

const change = (
  page: WatchPage,
  index: number,
  next: (row: PageRow, rows: PageRow[]) => PageRow,
) => {
  const rows = pageRows(page);
  return fromRows(rows.map((row, i) => (i === index ? next(row, rows) : row)));
};

/** Puts a field into a slot, drawn as told */
export function setPageField(
  page: WatchPage,
  slot: number,
  field: string,
  look: Look = null,
): WatchPage {
  const fields = page.fields.map((current, i) =>
    i === slot ? field : current,
  );
  return withLooks(
    { ...page, fields },
    fields.map((_, i) => (i === slot ? look : (page.styles?.[i] ?? null))),
  );
}

export const moveRow = (page: WatchPage, from: number, to: number) =>
  fromRows(arrayMove(pageRows(page), from, to));

export const setRowHeight = (
  page: WatchPage,
  index: number,
  height: WatchRowHeight,
) => change(page, index, (row) => ({ ...row, height }));

/** The last fields of the row go, or new ones come */
export const setRowCount = (page: WatchPage, index: number, count: number) =>
  change(page, index, (row, rows) => {
    const cells = row.cells.slice(0, count);
    while (cells.length < count)
      cells.push(newCell([...rows, { height: 'S', cells }]));
    return { ...row, cells };
  });

export function addRow(page: WatchPage): WatchPage {
  const rows = pageRows(page);
  return fromRows([...rows, { height: 'S', cells: [newCell(rows)] }]);
}

export const removeRow = (page: WatchPage, index: number) =>
  fromRows(pageRows(page).filter((_, i) => i !== index));
