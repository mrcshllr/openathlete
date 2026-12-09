/**
 * The plan of a race on paper. A sheet of its own, printed from a frame out
 * of sight: the plan lives in a dialog, which a browser prints cut off at
 * the height of the screen.
 */

export interface PlanSheet {
  title: string;
  /** The line under the title: distance, climb, descent */
  summary: string;
  /** Lines of text above the table: the estimate, the fade */
  notes: string[];
  headers: string[];
  rows: string[][];
}

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (char) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        char
      ]!,
  );

/** The sheet as a page of HTML: a title, the notes, one table */
export function planSheetHtml(sheet: PlanSheet): string {
  const cells = (tag: string, values: string[]) =>
    values
      .map(
        (value, index) =>
          `<${tag}${index ? ' class="n"' : ''}>${escapeHtml(value)}</${tag}>`,
      )
      .join('');
  return [
    '<!doctype html><html><head><meta charset="utf-8">',
    `<title>${escapeHtml(sheet.title)}</title>`,
    '<style>',
    '@page{margin:12mm}',
    'body{font:11pt/1.35 system-ui,sans-serif;color:#000;margin:0}',
    'h1{font-size:16pt;margin:0 0 2mm}',
    'p{margin:0 0 2mm}',
    'table{border-collapse:collapse;width:100%;margin-top:4mm;font-variant-numeric:tabular-nums}',
    'th,td{padding:1.5mm 2mm;border-bottom:.3pt solid #999;text-align:left}',
    'th{font-weight:600}',
    '.n{text-align:right;white-space:nowrap}',
    'tr{break-inside:avoid}',
    'thead{display:table-header-group}',
    '</style></head><body>',
    `<h1>${escapeHtml(sheet.title)}</h1>`,
    `<p>${escapeHtml(sheet.summary)}</p>`,
    ...sheet.notes.map((note) => `<p>${escapeHtml(note)}</p>`),
    `<table><thead><tr>${cells('th', sheet.headers)}</tr></thead><tbody>`,
    ...sheet.rows.map((row) => `<tr>${cells('td', row)}</tr>`),
    '</tbody></table></body></html>',
  ].join('');
}

/** Prints the sheet; the page itself when a frame cannot be printed */
export function printPlanSheet(sheet: PlanSheet): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText =
    'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  frame.srcdoc = planSheetHtml(sheet);
  frame.onload = () => {
    const page = frame.contentWindow;
    if (!page) {
      frame.remove();
      window.print();
      return;
    }
    // Some browsers return from print() at once: the frame stays until the
    // dialog is closed, or a minute at most
    const done = () => frame.remove();
    page.addEventListener('afterprint', done);
    setTimeout(done, 60_000);
    page.focus();
    page.print();
  };
  document.body.appendChild(frame);
}
