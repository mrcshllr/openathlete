import { Input } from '@/components/ui/input';
import { useState } from 'react';

/**
 * A limit saved once typed, not at each key. What cannot be read goes back
 * to the saved value; a value past its bounds stops at them.
 */
export function WatchLimitInput({
  id,
  value,
  min,
  max,
  format,
  parse,
  unit,
  onChange,
}: {
  id: string;
  value: number;
  min: number;
  max: number;
  format: (value: number) => string;
  parse: (text: string) => number | null;
  unit: string;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    if (draft === null) return;
    const parsed = parse(draft);
    setDraft(null);
    if (parsed === null) return;
    const bounded = Math.min(max, Math.max(min, parsed));
    if (bounded !== value) onChange(bounded);
  };

  return (
    <>
      <Input
        id={id}
        className="w-20 text-right tabular-nums"
        value={draft ?? format(value)}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
      <span className="w-12 text-sm text-muted-foreground">{unit}</span>
    </>
  );
}
