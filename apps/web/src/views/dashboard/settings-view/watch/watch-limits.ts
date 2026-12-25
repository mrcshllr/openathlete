/** 5:30 for 330 seconds */
export const formatPace = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;

/** Seconds of 5:30, null for anything else */
export const parsePace = (text: string) => {
  const match = /^\s*(\d{1,2})[:.](\d{2})\s*$/.exec(text);
  if (!match || Number(match[2]) > 59) return null;
  return Number(match[1]) * 60 + Number(match[2]);
};

export const parseWhole = (text: string) =>
  /^\s*\d+\s*$/.test(text) ? Number(text) : null;
