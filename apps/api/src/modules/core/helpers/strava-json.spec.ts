import { parseStravaJson, transformStravaResponse } from './strava-json';

describe('parseStravaJson', () => {
  it('keeps the digits of ids too long for a JavaScript number', () => {
    expect(
      parseStravaJson(
        '[{"id":9223372036854775807,"athlete":{"id":9007199254740993}}]',
      ),
    ).toEqual([
      { id: '9223372036854775807', athlete: { id: '9007199254740993' } },
    ]);
  });

  it('leaves everything else as JSON.parse does', () => {
    const text =
      '{"id":9007199254740991,"short":42,"distance":10012.123456789012345,"name":"ride 9223372036854775807","manual":false,"gear":null}';
    expect(parseStravaJson(text)).toEqual(JSON.parse(text));
  });

  it('refuses what is not JSON, which axios receives as text', () => {
    expect(() => parseStravaJson('<html>')).toThrow(SyntaxError);
    expect(transformStravaResponse('<html>')).toBe('<html>');
    expect(transformStravaResponse('')).toBe('');
  });
});
