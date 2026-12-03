import { Injectable, inject, signal } from '@angular/core';
import { ActionRecorderService } from './action-recorder.service';
import { NetworkRecorderService } from './network-recorder.service';

export type SimulatedIssue = 'api500' | 'timeout' | 'error' | 'slow' | 'session' | 'jsError';

export const SIMULATOR_MENU: { id: SimulatedIssue; label: string }[] = [
  { id: 'api500', label: 'API failure (500)' },
  { id: 'timeout', label: 'Network timeout / offline' },
  { id: 'error', label: 'Simple error message' },
  { id: 'slow', label: 'Slow response' },
  { id: 'session', label: 'Session expired' },
  { id: 'jsError', label: 'JavaScript error' },
];

export const API_SYNC_URL = 'api/legal-holds/sync.json';
export const OFFLINE_URL = 'http://10.255.255.1/api/ping';
export const SLOW_ASSET_URL = 'favicon.ico';
export const TIMEOUT_MS = 3000;
export const RETRY_DISABLED_MS = 5000;
export const SLOW_MS = 6000;

/** Holds the active simulated issue state that the Legal Holds dashboard renders. */
@Injectable({ providedIn: 'root' })
export class IssueSimulatorService {
  private readonly recorder = inject(NetworkRecorderService);
  private readonly actions = inject(ActionRecorderService);
  private timers: ReturnType<typeof setTimeout>[] = [];
  private aborter: AbortController | null = null;
  private generation = 0;

  readonly syncError = signal('');
  readonly offline = signal(false);
  readonly retryDisabled = signal(false);
  readonly errorAlert = signal('');
  readonly loading = signal(false);
  readonly sessionExpired = signal(false);
  readonly crashId = signal('');

  run(issue: SimulatedIssue): void {
    this.actions.record('simulated', `Simulated issue: ${SIMULATOR_MENU.find((m) => m.id === issue)?.label ?? issue}`);
    switch (issue) {
      case 'api500':
        this.syncError.set('Legal hold sync failed (HTTP 500). Error E-5521.');
        void this.simulate500();
        break;
      case 'timeout':
        this.offline.set(true);
        this.retryDisabled.set(true);
        this.after(RETRY_DISABLED_MS, () => this.retryDisabled.set(false));
        void this.simulateTimeout();
        break;
      case 'error':
        this.errorAlert.set('Unable to load custodian stats. Please try again later. (E-4102)');
        break;
      case 'slow':
        this.loading.set(true);
        this.after(SLOW_MS, () => this.loading.set(false));
        void this.simulateSlow();
        break;
      case 'session':
        this.sessionExpired.set(true);
        break;
      case 'jsError':
        try {
          throw new Error('Simulated rendering failure in Legal Holds table');
        } catch (err) {
          const id = 'COR-' + Math.random().toString(36).slice(2, 10).toUpperCase();
          console.error(`[${id}]`, err);
          this.crashId.set(id);
        }
        break;
    }
  }

  clear(): void {
    this.generation++;
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.aborter?.abort();
    this.aborter = null;
    this.syncError.set('');
    this.offline.set(false);
    this.retryDisabled.set(false);
    this.errorAlert.set('');
    this.loading.set(false);
    this.sessionExpired.set(false);
    this.crashId.set('');
  }

  private after(ms: number, fn: () => void): void {
    this.timers.push(setTimeout(fn, ms));
  }

  private async simulate500(): Promise<void> {
    const startedAt = Date.now();
    const t0 = performance.now();
    try {
      // A real request (a 404 from the dev server); the 500 below is what the app "saw".
      await fetch(API_SYNC_URL, { method: 'POST' });
    } catch {
      /* the synthetic entry is still recorded */
    }
    this.recorder.record({
      startedAt,
      method: 'POST',
      url: this.abs(API_SYNC_URL),
      status: 500,
      statusText: 'Internal Server Error',
      requestHeaders: {},
      responseHeaders: { 'content-type': 'application/json' },
      mimeType: 'application/json',
      time: performance.now() - t0,
      size: -1,
      source: 'fetch',
    });
  }

  private async simulateTimeout(): Promise<void> {
    const ctrl = new AbortController();
    this.aborter = ctrl;
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    this.timers.push(timer);
    try {
      await fetch(OFFLINE_URL, { signal: ctrl.signal });
    } catch {
      /* expected: recorded by the network recorder as a failed request */
    }
  }

  private async simulateSlow(): Promise<void> {
    const gen = this.generation;
    const startedAt = Date.now();
    const t0 = performance.now();
    try {
      await fetch(SLOW_ASSET_URL, { cache: 'no-store' });
    } catch {
      /* ignore */
    }
    await new Promise<void>((resolve) => this.after(SLOW_MS - 500, resolve));
    if (gen !== this.generation) {
      return;
    }
    this.recorder.record({
      startedAt,
      method: 'GET',
      url: this.abs(SLOW_ASSET_URL),
      status: 200,
      statusText: 'OK',
      requestHeaders: {},
      responseHeaders: {},
      mimeType: 'image/x-icon',
      time: performance.now() - t0,
      size: -1,
      source: 'fetch',
    });
  }

  private abs(u: string): string {
    try {
      return new URL(u, document.baseURI).href;
    } catch {
      return u;
    }
  }
}
