import {
  PmtilesEntry,
  PmtilesHeader,
  findPmtilesEntry,
  planPmtilesCut,
  pmtilesId,
  readPmtilesDirectory,
  readPmtilesHeader,
  writePmtilesDirectory,
} from './pmtiles';

describe('pmtiles', () => {
  it('numbers tiles as the format does', () => {
    // From the specification
    expect(pmtilesId({ z: 0, x: 0, y: 0 })).toBe(0);
    expect(pmtilesId({ z: 1, x: 0, y: 0 })).toBe(1);
    expect(pmtilesId({ z: 1, x: 0, y: 1 })).toBe(2);
    expect(pmtilesId({ z: 1, x: 1, y: 1 })).toBe(3);
    expect(pmtilesId({ z: 1, x: 1, y: 0 })).toBe(4);
    expect(pmtilesId({ z: 2, x: 0, y: 0 })).toBe(5);
    expect(pmtilesId({ z: 12, x: 3423, y: 1763 })).toBe(19078479);
  });

  it('writes a directory it reads the same', () => {
    const entries: PmtilesEntry[] = [
      { id: 5, run: 1, length: 300, offset: 0 },
      { id: 6, run: 3, length: 20, offset: 300 },
      { id: 90_000_000_000, run: 1, length: 300, offset: 0 },
    ];
    const read = readPmtilesDirectory(writePmtilesDirectory(entries), 2);
    expect(read).toEqual(entries);
    expect(findPmtilesEntry(read, 8)).toEqual(entries[1]);
    expect(findPmtilesEntry(read, 9)).toBeNull();
    expect(findPmtilesEntry(read, 4)).toBeNull();
  });

  it('lays out a cut: tiles in order, alike ones once', () => {
    const { head, spans, bytes } = planPmtilesCut(
      { tileCompression: 2, tileType: 1 } as PmtilesHeader,
      [
        { id: 30, run: 1, length: 7, offset: 500 },
        { id: 21, run: 1, length: 10, offset: 100 },
        { id: 22, run: 1, length: 10, offset: 100 },
        { id: 40, run: 1, length: 10, offset: 100 },
      ],
      { bbox: [11, 47, 11.5, 47.5], zooms: [12, 14], metadata: {} },
    );
    expect(spans).toEqual([
      { offset: 100, length: 10 },
      { offset: 500, length: 7 },
    ]);
    const header = readPmtilesHeader(head);
    expect(header).toMatchObject({ minZoom: 12, maxZoom: 14, tileType: 1 });
    expect(header.data).toEqual({ offset: head.length, length: 17 });
    expect(bytes).toBe(head.length + 17);
    const { offset, length } = header.root;
    expect(
      readPmtilesDirectory(head.subarray(offset, offset + length), 2),
    ).toEqual([
      { id: 21, run: 2, length: 10, offset: 0 },
      { id: 30, run: 1, length: 7, offset: 10 },
      { id: 40, run: 1, length: 10, offset: 0 },
    ]);
  });

  it('refuses another file', () => {
    expect(() => readPmtilesHeader(Buffer.from('<html>'))).toThrow();
  });
});
