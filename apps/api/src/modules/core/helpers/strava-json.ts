type SourceReviver = (
  key: string,
  value: unknown,
  // Set for primitives only (ES "JSON.parse source text access", Node 21+)
  context?: { source?: string },
) => unknown;

const parseWithSource = JSON.parse as (
  text: string,
  reviver: SourceReviver,
) => unknown;

/**
 * Parses JSON from Strava without rounding its ids. They can be 64-bit
 * integers, which a JavaScript number no longer holds exactly above 2^53: such
 * an integer comes back as the string of its digits, any other value as usual.
 *
 * Reading `id_str` instead would not be enough: webhook events have none.
 */
export function parseStravaJson(text: string): unknown {
  // Every unsafe integer has 16 digits or more: most payloads have none, and
  // skip the slower parsing
  if (!/\d{16}/.test(text)) return JSON.parse(text);
  return parseWithSource(text, (_key, value, context) =>
    typeof value === 'number' &&
    !Number.isSafeInteger(value) &&
    context?.source &&
    /^\d+$/.test(context.source)
      ? context.source
      : value,
  );
}

/** For axios, which like by default leaves a body that is not JSON as text */
export function transformStravaResponse(data: unknown): unknown {
  if (typeof data !== 'string') return data;
  try {
    return parseStravaJson(data);
  } catch {
    return data;
  }
}
