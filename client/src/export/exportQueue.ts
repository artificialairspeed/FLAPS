/**
 * Story queue export (print-ready HTML report for PDF), moved
 * from public/app.js. The report HTML carries its own inline CSS because it is
 * an output document, not app UI (docs/react-migration-plan.md section 6).
 */
import { isFinalizedValue } from '../../../public/story-revote.js';
import type { Story } from '../room/types';

export interface ExportMeta {
  roomId: string;
  dateStr: string;
  timeStr: string;
  now: Date;
}

export interface QueueSummary {
  total: number;
  finalized: number;
  pointsTotal: number;
}

/** Whether a story has a usable final points value (shared predicate). */
function hasFinalPoints(story: Story | null | undefined): boolean {
  return isFinalizedValue(story?.finalPoints);
}

/** Room/date metadata for the export report. */
export function buildExportMeta(roomId: string | null | undefined, now: Date = new Date()): ExportMeta {
  const dateStr = now.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  const timeStr = now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  return { roomId: roomId || '—', dateStr, timeStr, now };
}

/** Summarize the queue: totals and sum of final points. */
export function summarizeQueue(queue: Story[]): QueueSummary {
  let finalized = 0;
  let pointsTotal = 0;
  queue.forEach((s) => {
    if (hasFinalPoints(s)) {
      finalized += 1;
      const n = Number(s.finalPoints);
      if (Number.isFinite(n)) pointsTotal += n;
    }
  });
  return { total: queue.length, finalized, pointsTotal };
}

/** Escape a value for safe insertion into HTML. */
export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => (
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[ch]
  ));
}

/**
 * Self-contained, print-ready HTML document for the queue. The report opens
 * from a Blob URL, whose base URL is not the app's, so icon and logo paths are
 * made absolute against `assetBase` (the serving origin).
 */
export function buildExportHtml(queue: Story[], meta: ExportMeta, summary: QueueSummary, assetBase: string): string {
  const rows = queue.map((s, i) => {
    const ptsCell = hasFinalPoints(s)
      ? `<span class="pts">${escapeHtml(s.finalPoints)}</span>`
      : '<span class="ptsNone">Not estimated</span>';
    // Uppercase before escaping so HTML entities (&amp;) stay intact while the
    // story name itself renders — and copies out of the PDF — in ALL CAPS.
    const titleUpper = String(s.title ?? '').toUpperCase();
    return `<tr>
        <td class="idx">${i + 1}</td>
        <td class="jira">${escapeHtml(s.number) || '<span class="dash">—</span>'}</td>
        <td class="story">
          <div class="titleText">${escapeHtml(titleUpper) || '<span class="dash">—</span>'}</div>
        </td>
        <td class="ptsCol">${ptsCell}</td>
      </tr>`;
  }).join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>FLAPS — Story Point Estimates</title>
<link rel="icon" type="image/png" sizes="32x32" href="${assetBase}/favicon-32.png" />
<link rel="icon" type="image/png" sizes="16x16" href="${assetBase}/favicon-16.png" />
<link rel="apple-touch-icon" href="${assetBase}/apple-touch-icon.png" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;900&display=swap" rel="stylesheet" />
<style>
  :root{
    --accent:#7c9aff;
    --ink:#e4e8f0;
    --muted:#8a96a8;
    --line:#2a3244;
    --line-strong:#3a4558;
    --soft:#1a2236;
    --accent-soft:#1e2a4a;
  }
  *{ box-sizing:border-box; }
  html,body{ margin:0; padding:0; }
  body{
    font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;
    color:var(--ink);
    background:#121826;
    line-height:1.5;
    -webkit-print-color-adjust:exact;
    print-color-adjust:exact;
  }
  .sheet{ max-width:820px; margin:0 auto; padding:40px 44px; }
  header.report{
    display:flex; align-items:center; justify-content:space-between;
    gap:24px; padding-bottom:18px; margin-bottom:24px;
    border-bottom:3px solid var(--accent);
  }
  .brandBlock{ display:flex; align-items:center; gap:14px; }
  .brandLogo{ width:44px; height:44px; border-radius:8px; flex:none; }
  .brandBlock .title{ font-size:24px; font-weight:900; letter-spacing:-.02em; margin:0; }
  .brandBlock .subtitle{ font-size:12px; font-weight:600; letter-spacing:.14em; text-transform:uppercase; color:var(--muted); margin:4px 0 0; }
  .metaBlock{ text-align:right; font-size:12px; color:var(--muted); }

  .summary{ display:flex; gap:12px; margin-bottom:26px; flex-wrap:wrap; }
  .statCard{
    flex:1 1 0; min-width:120px;
    border:1px solid var(--line); border-radius:8px;
    padding:14px 16px; background:var(--soft);
  }
  .statCard.accent{ background:var(--accent-soft); border-color:#3a4a7a; }
  .statCard .statLabel{ font-size:10px; font-weight:700; letter-spacing:.1em; text-transform:uppercase; color:var(--muted); }
  .statCard .statValue{ font-size:26px; font-weight:800; margin-top:4px; }
  .statCard.accent .statValue{ color:var(--accent); }

  table{ width:100%; border-collapse:collapse; font-size:13px; }
  thead th{
    text-align:left; font-size:10px; font-weight:700; letter-spacing:.1em; text-transform:uppercase;
    color:var(--muted); padding:0 12px 10px; border-bottom:2px solid var(--line-strong);
  }
  thead th.idx{ width:36px; text-align:center; }
  thead th.ptsCol{ text-align:center; width:110px; }
  tbody td{ padding:14px 12px; border-bottom:1px solid var(--line); vertical-align:top; }
  tbody tr:nth-child(even){ background:var(--soft); }
  td.idx{ text-align:center; color:var(--muted); font-weight:600; }
  td.jira{ font-weight:700; color:var(--accent); white-space:nowrap; }
  .titleText{ font-weight:600; }
  .dash{ color:var(--line-strong); }
  td.ptsCol{ text-align:center; }
  .pts{
    display:inline-block; min-width:38px; padding:6px 12px;
    background:var(--accent); color:#fff; border-radius:999px;
    font-weight:800; font-size:14px;
  }
  .ptsNone{ font-size:11px; font-style:italic; color:var(--muted); }

  footer.report{
    margin-top:28px; padding-top:16px; border-top:1px solid var(--line);
    display:flex; justify-content:space-between; align-items:center;
    font-size:11px; color:var(--muted);
  }
  footer.report .totals{ font-weight:700; color:var(--ink); }
  footer.report .totals span{ color:var(--accent); }

  @page{ margin:0; size:letter; }
  @media print{
    html, body{ background:#121826 !important; color:#e4e8f0 !important; -webkit-print-color-adjust:exact !important; print-color-adjust:exact !important; color-adjust:exact !important; margin:0; padding:0; overflow:hidden; height:100%; width:100%; }
    .sheet{ padding:16mm; max-width:none; }
    tbody tr{ break-inside:avoid; }
    .statCard{ background:#1a2236 !important; border-color:#2a3244 !important; }
    .statCard.accent{ background:#1e2a4a !important; border-color:#3a4a7a !important; }
    tbody tr:nth-child(even){ background:#1a2236 !important; }
    .pts{ background:#7c9aff !important; color:#fff !important; }
    header.report{ border-bottom-color:#7c9aff !important; }
    footer.report{ border-top-color:#2a3244 !important; }
  }
</style>
</head>
<body>
  <div class="sheet">
    <header class="report">
      <div class="brandBlock">
        <img class="brandLogo" src="${assetBase}/app-icon.png" alt="FLAPS logo" />
        <div class="brandText">
          <p class="title">Story Point Estimates</p>
          <p class="subtitle">FLAPS · Fibonacci Lean Agile Pointing System</p>
        </div>
      </div>
      <div class="metaBlock">
        <div>${escapeHtml(meta.dateStr)}</div>
        <div>${escapeHtml(meta.timeStr)}</div>
      </div>
    </header>

    <section class="summary">
      <div class="statCard">
        <div class="statLabel">Stories</div>
        <div class="statValue">${summary.total}</div>
      </div>
      <div class="statCard">
        <div class="statLabel">Estimated</div>
        <div class="statValue">${summary.finalized}</div>
      </div>
      <div class="statCard accent">
        <div class="statLabel">Total Points</div>
        <div class="statValue">${summary.pointsTotal}</div>
      </div>
    </section>

    <table>
      <thead>
        <tr>
          <th class="idx">#</th>
          <th class="jira">Jira</th>
          <th class="story">Story</th>
          <th class="ptsCol">Final Points</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
    </table>

    <footer class="report">
      <span>Generated by FLAPS</span>
      <span class="totals">Total: <span>${summary.pointsTotal}</span> points across ${summary.finalized} estimated ${summary.finalized === 1 ? 'story' : 'stories'}</span>
    </footer>
  </div>
  <script>
    (function(){
      // Scale content to fit a single printed page — only during print
      function scaleToFit(){
        var sheet = document.querySelector('.sheet');
        var pageH = 1056;
        var pageW = 816;
        sheet.style.transform = '';
        sheet.style.transformOrigin = 'top left';
        sheet.style.width = '';
        sheet.style.height = '';
        document.body.style.overflow = '';
        document.body.style.height = '';
        document.body.style.width = '';
        var rect = sheet.getBoundingClientRect();
        var scaleX = pageW / rect.width;
        var scaleY = pageH / rect.height;
        var scale = Math.min(scaleX, scaleY, 1);
        if(scale < 1){
          sheet.style.transform = 'scale(' + scale + ')';
          sheet.style.transformOrigin = 'top left';
          sheet.style.width = (pageW / scale) + 'px';
          sheet.style.height = (pageH / scale) + 'px';
          document.body.style.overflow = 'hidden';
          document.body.style.height = pageH + 'px';
          document.body.style.width = pageW + 'px';
        }
      }
      function resetScale(){
        var sheet = document.querySelector('.sheet');
        sheet.style.transform = '';
        sheet.style.width = '';
        sheet.style.height = '';
        document.body.style.overflow = '';
        document.body.style.height = '';
        document.body.style.width = '';
      }
      window.addEventListener('beforeprint', scaleToFit);
      window.addEventListener('afterprint', resetScale);
    })();
  </script>
</body>
</html>`;
}

/**
 * Open the report HTML in a new tab from a Blob URL. Returns false when the
 * popup was blocked. The URL is revoked after 60 s.
 */
export function openReport(html: string, win: Window = window): boolean {
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
  const opened = win.open(url, '_blank');
  if (!opened) {
    URL.revokeObjectURL(url);
    return false;
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}
