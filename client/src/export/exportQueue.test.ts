import { describe, expect, it } from 'vitest';
import {
  buildExportHtml,
  buildExportMeta,
  escapeHtml,
  summarizeQueue,
} from './exportQueue';
import type { Story } from '../room/types';

const queue: Story[] = [
  { id: '1', number: 'FL-1', title: 'Login | logout\nflow', finalPoints: '5' },
  { id: '2', number: '', title: 'Fish & <chips>', finalPoints: null },
  { id: '3', number: 'FL-3', title: 'Cache', finalPoints: '3' },
  { id: '4', number: 'FL-4', title: 'Blank', finalPoints: '  ' },
];

const meta = { roomId: 'ABC', dateStr: 'May 1, 2026', timeStr: '09:30 AM', now: new Date(0) };

describe('summarizeQueue', () => {
  it('counts finalized stories and sums their points', () => {
    expect(summarizeQueue(queue)).toEqual({ total: 4, finalized: 2, pointsTotal: 8 });
  });
});

describe('buildExportHtml', () => {
  it('escapes values, uppercases titles and uses the asset base', () => {
    const html = buildExportHtml(queue, meta, summarizeQueue(queue), 'https://flaps.example');
    expect(html).toContain('FISH &amp; &lt;CHIPS&gt;');
    expect(html).toContain('<span class="pts">5</span>');
    expect(html).toContain('<span class="ptsNone">Not estimated</span>');
    expect(html).toContain('src="https://flaps.example/app-icon.png"');
    expect(html).toContain('href="https://flaps.example/favicon-32.png"');
    expect(html).toContain('Total: <span>8</span> points across 2 estimated stories');
    expect(html).not.toContain('Fish & <chips>');
  });

  it('uses the singular for one estimated story', () => {
    const one = [queue[0]];
    expect(buildExportHtml(one, meta, summarizeQueue(one), '')).toContain('across 1 estimated story</span>');
  });

  it('escapes HTML special characters', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });
});

describe('export meta', () => {
  it('falls back to a dash for a missing room id', () => {
    expect(buildExportMeta(null).roomId).toBe('—');
    expect(buildExportMeta('XYZ').roomId).toBe('XYZ');
  });
});
