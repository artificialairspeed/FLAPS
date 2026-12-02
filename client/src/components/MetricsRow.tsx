import { Chip, Text } from '@jetstream/core';
import type { Metric } from '../room/types';

/** Final/Min/Max/Avg/Median: label over value, separated by thin dividers (TRIO stats row). */
export function MetricsRow({ metrics }: { metrics: Metric[] }) {
  return (
    <dl className="flex flex-wrap m-0" aria-label="Results">
      {metrics.map((m, i) => (
        <div
          key={m.label}
          className={`flex flex-col gap-1 px-16 py-4${i > 0 ? ' border-l border-solid flaps-divider' : ''}`}
        >
          <dt className="text-xs uppercase font-semibold text-gray-600">{m.label}</dt>
          <dd className="m-0">{m.final ? <Chip color="blue">{m.value}</Chip> : <Text>{m.value}</Text>}</dd>
        </div>
      ))}
    </dl>
  );
}
