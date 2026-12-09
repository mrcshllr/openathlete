import { describe, expect, it } from 'vitest';

import { planSheetHtml } from './race-plan-print';

describe('planSheetHtml', () => {
  const sheet = {
    title: 'Hill & dale <ultra>',
    summary: '42 km · D+ 2,400 m',
    notes: ['Estimate: between 5:10 and 7:40'],
    headers: ['Waypoints', 'km', 'Arrival'],
    rows: [
      ['Summit "hut"', '12.5', '08:45'],
      ['Finish', '42.0', '13:20'],
    ],
  };

  it('writes the title, the notes and one row per leg', () => {
    const html = planSheetHtml(sheet);
    expect(html).toContain('<p>42 km · D+ 2,400 m</p>');
    expect(html).toContain('<p>Estimate: between 5:10 and 7:40</p>');
    expect(html.match(/<tr>/g)).toHaveLength(3);
    // Figures to the right, names to the left
    expect(html).toContain('<td>Finish</td><td class="n">42.0</td>');
  });

  it('escapes what the user named', () => {
    const html = planSheetHtml(sheet);
    expect(html).toContain('<h1>Hill &amp; dale &lt;ultra&gt;</h1>');
    expect(html).toContain('<td>Summit &quot;hut&quot;</td>');
    expect(html).not.toContain('<ultra>');
  });
});
