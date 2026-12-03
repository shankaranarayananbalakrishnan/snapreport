import { Injectable, inject } from '@angular/core';
import { RedactionService } from './redaction.service';

export const NET_MAX_ENTRIES = 200;
export const NET_MAX_AGE_MS = 10 * 60 * 1000;

export interface NetEntry {
  /** Epoch ms. */
  startedAt: number;
  method: string;
  url: string;
  status: number;
  statusText: string;
  requestHeaders: Record<string, string>;
  responseHeaders: Record<string, string>;
  mimeType: string;
  /** Total time in ms. */
  time: number;
  /** Body size in bytes, -1 when unknown. */
  size: number;
  error?: string;
  source: 'fetch' | 'xhr' | 'resource' | 'navigation';
}

export interface HarResult {
  json: string;
  sizeBytes: number;
  entries: number;
  failedRequests: number;
  domains: number;
  durationMs: number;
  topFailure: string;
}

const SENSITIVE_HEADERS = new Set(['authorization', 'cookie', 'set-cookie', 'proxy-authorization', 'x-api-key']);
const SENSITIVE_PARAM = /([?&](?:access_token|token|api_key|apikey|key|auth|password|secret)=)[^&#]*/gi;

function headersToRecord(h: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    if (typeof Headers !== 'undefined' && h !== undefined && h !== null) {
      new Headers(h as HeadersInit).forEach((v, k) => (out[k] = v));
    }
  } catch {
    /* ignore */
  }
  return out;
}

function parseRawHeaders(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  raw
    .trim()
    .split(/[\r\n]+/)
    .forEach((line) => {
      const i = line.indexOf(':');
      if (i > 0) {
        out[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
      }
    });
  return out;
}

function absoluteUrl(u: string): string {
  try {
    return new URL(u, document.baseURI).href;
  } catch {
    return u;
  }
}

/**
 * Records real in-page network activity: fetch, XMLHttpRequest, and Performance resource and
 * navigation entries. Wrappers only observe; they never alter request behaviour.
 */
@Injectable({ providedIn: 'root' })
export class NetworkRecorderService {
  private readonly redaction = inject(RedactionService);
  private buffer: NetEntry[] = [];
  private started = false;
  private readonly pageStart = Date.now();

  get entryCount(): number {
    return this.prune().length;
  }

  start(): void {
    if (this.started || typeof window === 'undefined') {
      return;
    }
    this.started = true;
    try {
      this.observePerformance();
    } catch {
      /* PerformanceObserver unavailable */
    }
    try {
      this.wrapFetch();
      this.wrapXhr();
    } catch {
      /* ignore */
    }
  }

  /** Adds an entry and applies the rolling limits. */
  record(entry: NetEntry): void {
    this.buffer.push(entry);
    this.prune();
  }

  clear(): void {
    this.buffer = [];
  }

  entries(): readonly NetEntry[] {
    return this.prune();
  }

  /** Plain-text summary lines (unredacted; callers redact), failures first. */
  summaryLines(max = 8): string[] {
    const list = this.entries();
    const failed = list.filter((e) => this.isFailed(e));
    const rest = list.filter((e) => !this.isFailed(e));
    const lines = [`${list.length} requests, ${failed.length} failed`];
    for (const e of [...failed, ...rest].slice(0, max)) {
      lines.push(`${e.method} ${e.url} ${e.status || e.error || 'n/a'} ${Math.round(e.time)}ms`);
    }
    return lines;
  }

  /** Builds HAR 1.2 JSON from the real buffer, redacted. Returns null when the buffer is empty. */
  buildHar(): HarResult | null {
    const list = this.entries();
    if (list.length === 0) {
      return null;
    }
    const red = (s: string): string => this.redaction.redact(s).text;
    const redactHeaders = (h: Record<string, string>) =>
      Object.entries(h).map(([name, value]) => ({
        name,
        value: SENSITIVE_HEADERS.has(name.toLowerCase()) ? '[REDACTED]' : red(value),
      }));
    const redactUrl = (u: string): string => red(u.replace(SENSITIVE_PARAM, '$1[REDACTED]'));
    const startedDateTime = new Date(Math.min(...list.map((e) => e.startedAt))).toISOString();
    const harEntries = [...list]
      .sort((a, b) => a.startedAt - b.startedAt)
      .map((e) => {
        const url = redactUrl(e.url);
        let queryString: { name: string; value: string }[] = [];
        try {
          queryString = [...new URL(url).searchParams.entries()].map(([name, value]) => ({ name, value }));
        } catch {
          /* ignore */
        }
        const time = Math.max(0, Math.round(e.time * 100) / 100);
        return {
          pageref: 'page_1',
          startedDateTime: new Date(e.startedAt).toISOString(),
          time,
          request: {
            method: e.method,
            url,
            httpVersion: 'HTTP/1.1',
            cookies: [],
            headers: redactHeaders(e.requestHeaders),
            queryString,
            headersSize: -1,
            bodySize: -1,
          },
          response: {
            status: e.status,
            statusText: e.statusText,
            httpVersion: 'HTTP/1.1',
            cookies: [],
            headers: redactHeaders(e.responseHeaders),
            content: { size: e.size, mimeType: e.mimeType },
            redirectURL: '',
            headersSize: -1,
            bodySize: e.size,
          },
          cache: {},
          timings: { send: 0, wait: time, receive: 0 },
          ...(e.error ? { _error: red(e.error) } : {}),
        };
      });
    const har = {
      log: {
        version: '1.2',
        creator: { name: 'SnapReport', version: '1.0' },
        pages: [
          {
            startedDateTime: new Date(this.pageStart).toISOString(),
            id: 'page_1',
            title: typeof document !== 'undefined' ? document.title || location.href : 'page',
            pageTimings: { onLoad: -1 },
          },
        ],
        entries: harEntries,
      },
    };
    const json = JSON.stringify(har, null, 2);
    const failed = list.filter((e) => this.isFailed(e));
    const domains = new Set<string>();
    list.forEach((e) => {
      try {
        domains.add(new URL(e.url).host);
      } catch {
        /* ignore */
      }
    });
    const ends = list.map((e) => e.startedAt + e.time);
    const top = failed[failed.length - 1];
    return {
      json,
      sizeBytes: new Blob([json]).size,
      entries: list.length,
      failedRequests: failed.length,
      domains: domains.size,
      durationMs: Math.round(Math.max(...ends) - Math.min(...list.map((e) => e.startedAt))),
      topFailure: top ? red(`${top.method} ${this.shortPath(top.url)} ${top.status || 'error'}`) : 'None',
    };
  }

  private isFailed(e: NetEntry): boolean {
    return e.status >= 400 || !!e.error;
  }

  private shortPath(u: string): string {
    try {
      return new URL(u).pathname;
    } catch {
      return u;
    }
  }

  private prune(): NetEntry[] {
    const cutoff = Date.now() - NET_MAX_AGE_MS;
    if (this.buffer.length > 0 && this.buffer.some((e) => e.startedAt < cutoff)) {
      this.buffer = this.buffer.filter((e) => e.startedAt >= cutoff);
    }
    if (this.buffer.length > NET_MAX_ENTRIES) {
      this.buffer = this.buffer.slice(-NET_MAX_ENTRIES);
    }
    return this.buffer;
  }

  private observePerformance(): void {
    if (typeof PerformanceObserver === 'undefined') {
      return;
    }
    const origin = performance.timeOrigin;
    const onList = (list: PerformanceObserverEntryList): void => {
      for (const p of list.getEntries()) {
        if (p.entryType === 'navigation') {
          const n = p as PerformanceNavigationTiming;
          this.record({
            startedAt: origin + n.startTime,
            method: 'GET',
            url: n.name,
            status: n.responseStatus || 200,
            statusText: '',
            requestHeaders: {},
            responseHeaders: {},
            mimeType: 'text/html',
            time: n.duration,
            size: n.encodedBodySize || -1,
            source: 'navigation',
          });
        } else {
          const r = p as PerformanceResourceTiming;
          // fetch and XHR calls are recorded by the wrappers with richer data.
          if (r.initiatorType === 'fetch' || r.initiatorType === 'xmlhttprequest') {
            continue;
          }
          this.record({
            startedAt: origin + r.startTime,
            method: 'GET',
            url: r.name,
            status: r.responseStatus || 0,
            statusText: '',
            requestHeaders: {},
            responseHeaders: {},
            mimeType: r.initiatorType,
            time: r.duration,
            size: r.encodedBodySize || r.transferSize || -1,
            source: 'resource',
          });
        }
      }
    };
    for (const type of ['navigation', 'resource']) {
      try {
        new PerformanceObserver(onList).observe({ type, buffered: true });
      } catch {
        /* unsupported entry type */
      }
    }
  }

  private wrapFetch(): void {
    if (typeof window.fetch !== 'function') {
      return;
    }
    const orig = window.fetch;
    const self = this;
    window.fetch = function (this: unknown, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
      const startedAt = Date.now();
      const t0 = performance.now();
      const promise = orig.call(this ?? window, input, init);
      try {
        const isReq = typeof Request !== 'undefined' && input instanceof Request;
        const method = (init?.method ?? (isReq ? input.method : 'GET')).toUpperCase();
        const url = absoluteUrl(isReq ? input.url : String(input));
        const requestHeaders = headersToRecord(init?.headers ?? (isReq ? input.headers : undefined));
        promise.then(
          (res) => {
            const len = Number(res.headers.get('content-length'));
            self.record({
              startedAt,
              method,
              url,
              status: res.status,
              statusText: res.statusText,
              requestHeaders,
              responseHeaders: headersToRecord(res.headers),
              mimeType: (res.headers.get('content-type') ?? '').split(';')[0],
              time: performance.now() - t0,
              size: Number.isFinite(len) && res.headers.has('content-length') ? len : -1,
              source: 'fetch',
            });
          },
          (err: unknown) => {
            self.record({
              startedAt,
              method,
              url,
              status: 0,
              statusText: '',
              requestHeaders,
              responseHeaders: {},
              mimeType: '',
              time: performance.now() - t0,
              size: -1,
              error: err instanceof Error ? err.message : String(err),
              source: 'fetch',
            });
          },
        );
      } catch {
        /* never affect the request */
      }
      return promise;
    };
  }

  private wrapXhr(): void {
    if (typeof XMLHttpRequest === 'undefined') {
      return;
    }
    const proto = XMLHttpRequest.prototype;
    const origOpen = proto.open;
    const origSend = proto.send;
    const origSet = proto.setRequestHeader;
    const self = this;
    interface Meta {
      method: string;
      url: string;
      headers: Record<string, string>;
    }
    const metas = new WeakMap<XMLHttpRequest, Meta>();

    proto.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
      try {
        metas.set(this, { method: method.toUpperCase(), url: absoluteUrl(String(url)), headers: {} });
      } catch {
        /* ignore */
      }
      return (origOpen as (...a: unknown[]) => void).call(this, method, url, ...rest);
    } as typeof proto.open;

    proto.setRequestHeader = function (this: XMLHttpRequest, name: string, value: string) {
      const m = metas.get(this);
      if (m) {
        m.headers[name.toLowerCase()] = value;
      }
      return origSet.call(this, name, value);
    };

    proto.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
      try {
        const m = metas.get(this);
        if (m) {
          const startedAt = Date.now();
          const t0 = performance.now();
          this.addEventListener('loadend', () => {
            try {
              const headers = parseRawHeaders(this.getAllResponseHeaders());
              const len = Number(headers['content-length']);
              self.record({
                startedAt,
                method: m.method,
                url: m.url,
                status: this.status,
                statusText: this.statusText,
                requestHeaders: m.headers,
                responseHeaders: headers,
                mimeType: (headers['content-type'] ?? '').split(';')[0],
                time: performance.now() - t0,
                size: headers['content-length'] && Number.isFinite(len) ? len : -1,
                error: this.status === 0 ? 'Request failed or was aborted' : undefined,
                source: 'xhr',
              });
            } catch {
              /* ignore */
            }
          });
        }
      } catch {
        /* never affect the request */
      }
      return origSend.call(this, body);
    };
  }
}
