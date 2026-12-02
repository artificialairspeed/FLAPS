import { Chip, type ChipColor } from '@jetstream/core';
import type { Pill, PillKind } from '../room/types';

const PILL_COLOR: Record<PillKind, ChipColor> = { '': 'blue', good: 'green', warn: 'yellow' };

/** Section status pill. Chip has no live-region prop, so a polite span wraps it. */
export function StatusChip({ id, pill }: { id: string; pill: Pill }) {
  return (
    <span aria-live="polite">
      <Chip id={id} color={PILL_COLOR[pill.kind] ?? 'blue'}>
        {pill.text}
      </Chip>
    </span>
  );
}
