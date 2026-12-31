import { cn } from '@/utils/shadcn';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';
import { ReactNode } from 'react';

/** Cards one below the other, put in another order by their handles */
export function SortableList({
  count,
  onMove,
  children,
}: {
  count: number;
  onMove: (from: number, to: number) => void;
  children: ReactNode;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (over && active.id !== over.id)
          onMove(Number(active.id) - 1, Number(over.id) - 1);
      }}
    >
      <SortableContext
        // From 1: dnd-kit takes 0 for none
        items={Array.from({ length: count }, (_, i) => i + 1)}
        strategy={verticalListSortingStrategy}
      >
        <div className="space-y-2">{children}</div>
      </SortableContext>
    </DndContext>
  );
}

export function SortableCard({
  index,
  label,
  disabled,
  children,
}: {
  index: number;
  /** What the handle does, for those who cannot see it */
  label: string;
  /** Alone, there is no other place for it */
  disabled?: boolean;
  children: ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: index + 1, disabled });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'flex items-center rounded-2xl border bg-card',
        isDragging && 'relative z-10 shadow-lg',
      )}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        {...attributes}
        {...listeners}
        role="button"
        aria-label={label}
        disabled={disabled}
        className="flex w-10 shrink-0 cursor-grab touch-none items-center justify-center self-stretch rounded-l-2xl text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing disabled:cursor-default disabled:opacity-30"
      >
        <GripVertical className="size-5" />
      </button>
      {children}
    </div>
  );
}
