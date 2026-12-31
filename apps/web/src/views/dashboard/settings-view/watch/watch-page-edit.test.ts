import { describe, expect, it } from 'vitest';

import { WatchPage } from '@openathlete/shared';

import { displays, valueKinds } from './watch-field-options';
import {
  addRow,
  moveRow,
  removeRow,
  setPageField,
  setRowCount,
} from './watch-page-edit';

const page: WatchPage = {
  fields: ['pace', 'time', 'heartRateTrend'],
  styles: [null, null, { minutes: 15 }],
};

describe('a page of rows', () => {
  it('moves a row with its fields and how they are drawn', () => {
    expect(moveRow(page, 1, 0)).toEqual({
      fields: ['heartRateTrend', 'pace', 'time'],
      rows: [
        { count: 1, height: 'L' },
        { count: 2, height: 'S' },
      ],
      styles: [{ minutes: 15 }, null, null],
    });
  });

  it('fills up with fields the page does not have yet', () => {
    expect(addRow(page).fields).toEqual([...page.fields, 'distance']);
    expect(setRowCount(page, 1, 3).fields).toEqual([
      ...page.fields,
      'distance',
      'heartRate',
    ]);
    // Without a look left, none is saved
    expect(removeRow(page, 1)).toEqual({
      fields: ['pace', 'time'],
      rows: [{ count: 2, height: 'S' }],
    });
  });

  it('gives a new field no look but its own', () => {
    expect(setPageField(page, 2, 'altitudeProfile')).toEqual({
      fields: ['pace', 'time', 'altitudeProfile'],
    });
  });
});

describe('the forms of a field', () => {
  it('leads from a figure to its picture and back', () => {
    expect(displays('pace', null, true).fields.both).toBe('paceTrend');
    // On a bike the same trend is one of the speed
    expect(displays('speed', null, false).fields.both).toBe('paceTrend');
    expect(displays('paceTrend', null, false).fields.number).toBe('speed');
    expect(displays('heartRateZoneArc', null, true).fields.number).toBe(
      'heartRate',
    );
    expect(displays('clock', null, true).fields).toEqual({ number: 'clock' });
    expect(displays('timeInZones', null, true).fields.number).toBeUndefined();
  });

  it('knows the averages of a quantity', () => {
    expect(valueKinds('lapPower', null, true)?.current).toBe('lap');
    expect(valueKinds('powerTrend', { value: 'average' }, true)?.current).toBe(
      'average',
    );
    expect(valueKinds('altitude', null, true)).toBeNull();
  });
});
