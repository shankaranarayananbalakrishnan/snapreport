import { DiagnosticAttachment } from '../models/report.model';

const pad = (n: number): string => String(n).padStart(2, '0');

/** Formats a date as `YYYY-MM-DD_HH-mm-ss` (local time). */
export function formatTimestamp(now: Date): string {
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  return `${date}_${time}`;
}

/** Builds a simulated screenshot attachment (about 412 KB). No real capture happens. */
export function buildScreenshotAttachment(
  now: Date = new Date(),
  live?: { dataUrl: string; sizeBytes: number; width: number; height: number },
): DiagnosticAttachment {
  const stamp = formatTimestamp(now);
  return {
    id: `att-screenshot-${now.getTime()}`,
    kind: 'screenshot',
    fileName: `screenshot_${stamp}.png`,
    sizeBytes: live ? live.sizeBytes : 412 * 1024,
    capturedAt: now.toISOString(),
    mimeType: 'image/png',
    previewUrl: live ? live.dataUrl : 'assets/sample-screenshot.svg',
    meta: live ? { width: live.width, height: live.height } : {},
    simulated: !live,
    ...(live ? { live: true } : {}),
  };
}

/** Builds a simulated HAR attachment (about 1.8 MB). No real network capture happens. */
export function buildHarAttachment(now: Date = new Date()): DiagnosticAttachment {
  const stamp = formatTimestamp(now);
  return {
    id: `att-har-${now.getTime()}`,
    kind: 'har',
    fileName: `snapreport_session_${stamp}.har`,
    sizeBytes: Math.round(1.8 * 1024 * 1024),
    capturedAt: now.toISOString(),
    mimeType: 'application/json',
    meta: {
      entries: 142,
      domains: 6,
      failedRequests: 3,
      durationMs: 48210,
      redacted: true,
      topFailure: 'POST /api/invoices 502',
    },
    simulated: true,
  };
}

/** Builds a real HAR attachment from the in-page network recorder. The JSON stays in memory only. */
export function buildRealHarAttachment(
  har: {
    json: string;
    sizeBytes: number;
    entries: number;
    domains: number;
    failedRequests: number;
    durationMs: number;
    topFailure: string;
  },
  now: Date = new Date(),
): DiagnosticAttachment {
  return {
    id: `att-har-${now.getTime()}`,
    kind: 'har',
    fileName: `snapreport_session_${formatTimestamp(now)}.har`,
    sizeBytes: har.sizeBytes,
    capturedAt: now.toISOString(),
    mimeType: 'application/json',
    meta: {
      entries: har.entries,
      domains: har.domains,
      failedRequests: har.failedRequests,
      durationMs: har.durationMs,
      redacted: true,
      topFailure: har.topFailure,
    },
    simulated: false,
    live: true,
    harJson: har.json,
  };
}

/** Builds a recent-actions JSON attachment from the redacted action buffer. */
export function buildActionsAttachment(
  data: { json: string; sizeBytes: number; entries: number; durationMs: number; lines: string[] },
  now: Date = new Date(),
): DiagnosticAttachment {
  return {
    id: `att-actions-${now.getTime()}`,
    kind: 'actions',
    fileName: `recent-actions_${formatTimestamp(now)}.json`,
    sizeBytes: data.sizeBytes,
    capturedAt: now.toISOString(),
    mimeType: 'application/json',
    meta: {
      entries: data.entries,
      durationMs: data.durationMs,
      redacted: true,
      actionList: JSON.stringify(data.lines),
    },
    simulated: false,
    live: true,
    harJson: data.json,
  };
}

/** Builds a real screen recording attachment. The object URL is never persisted. */
export function buildVideoAttachment(
  video: { url: string; sizeBytes: number; durationMs: number; mimeType: string },
  now: Date = new Date(),
): DiagnosticAttachment {
  return {
    id: `att-video-${now.getTime()}`,
    kind: 'video',
    fileName: `screen-recording_${formatTimestamp(now)}.webm`,
    sizeBytes: video.sizeBytes,
    capturedAt: now.toISOString(),
    mimeType: video.mimeType,
    previewUrl: video.url,
    meta: { durationMs: video.durationMs, recordingAvailable: true },
    simulated: false,
    live: true,
  };
}

/**
 * Sample context text used by the share preview. It contains fake emails (.example),
 * documentation IPs (RFC 5737) and fake tokens so redaction has something to mask.
 * Nothing here is real data and nothing is captured from the user's machine.
 */
export const SAMPLE_SCREENSHOT_CONTEXT = [
  'Northwind dashboard - Orders overview',
  'Signed in as alex.morgan@acme.example',
  'Banner: Request failed for billing.admin@acme.example (POST /api/invoices 502)',
  'Server: 203.0.113.42',
].join('\n');

export const SAMPLE_HAR_CONTEXT = [
  'GET https://app.northwind.example/api/dashboard 200 from 198.51.100.7',
  'Authorization: Bearer tok-abc123def456ghi789',
  'Cookie jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmYWtlLXVzZXIifQ.fakesignature123',
  'X-Api-Key: sk_test_K3Y1234567890abcdef',
  'POST https://app.northwind.example/api/invoices 502 from 203.0.113.42',
  'Contact: support.contact@northwind.example',
].join('\n');