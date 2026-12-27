import { useEffect, useReducer } from 'react';

import { Plan, writeDraft } from './plan';

interface State {
  plan: Plan;
  /** What undo goes back to, the latest last */
  past: Plan[];
}

type Action =
  | { type: 'draw'; plan: Plan }
  | { type: 'write'; change: Partial<Plan> }
  | { type: 'undo' };

const MAX_PAST = 100;

function reduce({ plan, past }: State, action: Action): State {
  switch (action.type) {
    case 'draw':
      return { plan: action.plan, past: [...past, plan].slice(-MAX_PAST) };
    // Typing is no step of its own
    case 'write':
      return { plan: { ...plan, ...action.change }, past };
    case 'undo': {
      const before = past[past.length - 1];
      if (!before) return { plan, past };
      // Undoes the drawing, not the name typed meanwhile
      return { plan: { ...before, name: plan.name }, past: past.slice(0, -1) };
    }
  }
}

/** The plan being drawn, with its undo steps, kept as a draft on the device */
export function usePlan(initial: Plan, draftKey: string) {
  const [{ plan, past }, dispatch] = useReducer(reduce, {
    plan: initial,
    past: [],
  });
  const changed = plan !== initial;
  useEffect(() => {
    if (changed) writeDraft(draftKey, plan.points.length ? plan : null);
  }, [changed, draftKey, plan]);
  return {
    plan,
    canUndo: past.length > 0,
    draw: (change: Partial<Plan>) =>
      dispatch({ type: 'draw', plan: { ...plan, ...change } }),
    write: (change: Partial<Plan>) => dispatch({ type: 'write', change }),
    undo: () => dispatch({ type: 'undo' }),
  };
}
