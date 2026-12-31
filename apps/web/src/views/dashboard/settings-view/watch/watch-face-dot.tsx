import { Point } from './watch-face-layout';

/** Where the athlete, or the latest value, is */
export function Dot({
  at,
  radius,
  fill = '#fff',
}: {
  at: Point;
  radius: number;
  fill?: string;
}) {
  return (
    <>
      <circle cx={at.x} cy={at.y} r={radius + 2} fill="#000" />
      <circle cx={at.x} cy={at.y} r={radius} fill={fill} />
    </>
  );
}
