import { Injectable } from '@angular/core';
import { DiagnosticAttachment } from '../models/report.model';

export const ACTION_MAX_ENTRIES = 50;
export const ACTION_MAX_AGE_MS = 10 * 60 * 1000;

export type ActionType = 'click' | 'navigation' | 'input' | 'error' | 'simulated';

export interface ActionEntry {
  /** Epoch ms. */
  at: number;
  type: ActionType;
  description: string;
  /** Short human step such as `Clicked "Next"`. Absent for clicks with no usable label. */
  step?: string;
}

const MAX_DESC = 160;

const NAV_NAMES: Record<string, string> = {
  '': 'Dashboard',
  dashboard: 'Dashboard',
  'legal-holds': 'Legal Holds',
};

/** Friendly page name for a route path, e.g. `/legal-holds/new` becomes `Legal Holds / New`. */
export function pageNameOf(path: string): string {
  const parts = path.split('?')[0].split('/').filter(Boolean);
  if (!parts.length) return NAV_NAMES[''];
  return parts
    .map((p) => NAV_NAMES[p] ?? p.replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase()))
    .join(' / ');
}

/** Redacted action lines of a recent-actions attachment. Empty for older tickets or other kinds. */
export function actionLinesOf(list: readonly DiagnosticAttachment[] | undefined): string[] {
  const a = (list ?? []).find((x) => x.kind === 'actions');
  try {
    const raw = a?.meta?.['actionList'];
    const lines: unknown = typeof raw === 'string' ? JSON.parse(raw) : [];
    return Array.isArray(lines) ? lines.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function clip(s: string, n = 60): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
}

/** True when the element sits inside the SnapReport panel. */
export function isInsidePanel(el: Element | null): boolean {
  return !!el?.closest?.('sr-snapreport-panel');
}

function inPortal(): boolean {
  return typeof location !== 'undefined' && /^#?\/?portal(\/|$)/.test(location.hash.replace(/^#/, '').replace(/^\//, ''));
}

function labelOf(el: Element): string {
  const aria = el.getAttribute('aria-label');
  if (aria) return aria;
  const id = el.getAttribute('id');
  if (id && typeof document !== 'undefined') {
    const esc = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id.replace(/["\\]/g, '\\$&');
    const lab = document.querySelector(`label[for="${esc}"]`);
    if (lab?.textContent) return lab.textContent;
  }
  const wrap = el.closest('label');
  if (wrap) {
    // Drop the control itself so option text and values are never part of the label.
    const copy = wrap.cloneNode(true) as Element;
    copy.querySelectorAll('select, input, textarea, option').forEach((n) => n.remove());
    if (copy.textContent?.trim()) return copy.textContent;
  }
  return el.getAttribute('placeholder') ?? el.getAttribute('name') ?? '';
}

function pathOf(el: Element): string {
  const parts: string[] = [];
  let cur: Element | null = el;
  while (cur && parts.length < 3 && cur.tagName.toLowerCase() !== 'body') {
    const tag = cur.tagName.toLowerCase();
    const id = cur.getAttribute('id');
    parts.unshift(id ? `${tag}#${id}` : tag);
    cur = cur.parentElement;
  }
  return parts.join(' > ');
}

/**
 * Keeps a rolling buffer of the user's recent actions in the host product. It has no
 * dependencies so it can start at bootstrap without causing DI cycles. Typed values are
 * never recorded.
 */
@Injectable({ providedIn: 'root' })
export class ActionRecorderService {
  private buffer: ActionEntry[] = [];
  private started = false;

  start(): void {
    if (this.started || typeof window === 'undefined') {
      return;
    }
    this.started = true;
    document.addEventListener('click', (e) => this.onClick(e), true);
    document.addEventListener('change', (e) => this.onChange(e), true);
    window.addEventListener('hashchange', (e) => this.onNav(e.newURL));
    window.addEventListener('popstate', () => this.onNav(location.href));
    window.addEventListener('error', (e) => {
      const m = clip(e.message || 'Script error', MAX_DESC);
      this.record('error', m, Date.now(), `Error: ${m}`);
    });
    window.addEventListener('unhandledrejection', (e) => {
      const r: unknown = e.reason;
      const m = clip(r instanceof Error ? r.message : String(r ?? 'Unhandled rejection'), MAX_DESC);
      this.record('error', m, Date.now(), `Error: ${m}`);
    });
  }

  /** Adds an entry and applies the rolling limits. */
  record(type: ActionType, description: string, at = Date.now(), step?: string): void {
    this.buffer.push({ at, type, description: clip(description, MAX_DESC), ...(step ? { step: clip(step, 100) } : {}) });
    this.prune();
  }

  /** Records a router navigation (pushState does not fire hashchange or popstate). */
  recordRoute(url: string): void {
    if (typeof window === 'undefined' || /^\/?portal(\/|$|\?)/.test(url.replace(/^#/, ''))) return;
    const path = url.split('?')[0] || '/';
    const last = [...this.buffer].reverse().find((e) => e.type === 'navigation');
    const desc = `Navigated to ${path}`;
    if (last?.description === desc && this.buffer[this.buffer.length - 1] === last) return;
    this.record('navigation', desc, Date.now(), `Opened ${pageNameOf(path)}`);
  }

  /** Last `max` meaningful steps, oldest first, with consecutive repeats collapsed. */
  steps(max = 5): string[] {
    const out: string[] = [];
    for (const e of this.entries()) {
      if (e.step && out[out.length - 1] !== e.step) out.push(e.step);
    }
    return out.slice(-max);
  }

  entries(): readonly ActionEntry[] {
    return this.prune();
  }

  get entryCount(): number {
    return this.prune().length;
  }

  clear(): void {
    this.buffer = [];
  }

  private prune(): ActionEntry[] {
    const cutoff = Date.now() - ACTION_MAX_AGE_MS;
    if (this.buffer.some((e) => e.at < cutoff)) {
      this.buffer = this.buffer.filter((e) => e.at >= cutoff);
    }
    if (this.buffer.length > ACTION_MAX_ENTRIES) {
      this.buffer = this.buffer.slice(-ACTION_MAX_ENTRIES);
    }
    return this.buffer;
  }

  private ignored(el: Element | null): boolean {
    return isInsidePanel(el) || inPortal();
  }

  private onClick(e: Event): void {
    try {
      const target = e.target instanceof Element ? e.target : null;
      if (!target || this.ignored(target)) {
        return;
      }
      const found = target.closest('button, a, [role], input, select, textarea, label, summary');
      const el = found ?? target;
      const tag = el.tagName.toLowerCase();
      if (el instanceof HTMLInputElement && el.type === 'password') {
        return;
      }
      const isField = tag === 'input' || tag === 'textarea' || tag === 'select';
      // Field text is a value; use only its label.
      const name = clip(el.getAttribute('aria-label') ?? (isField ? labelOf(el) : el.textContent ?? ''));
      const role = el.getAttribute('role') ?? (tag === 'a' ? 'link' : tag === 'button' ? 'button' : tag);
      // Selects are recorded by their change event (label plus chosen value).
      const step = found && name && tag !== 'select' ? `Clicked "${name}"` : undefined;
      this.record('click', `Clicked ${role} "${name || '(unlabelled)'}" [${pathOf(el)}]`, Date.now(), step);
    } catch {
      /* never affect the page */
    }
  }

  private onChange(e: Event): void {
    try {
      const el = e.target instanceof Element ? e.target : null;
      if (!el || this.ignored(el)) {
        return;
      }
      if (el instanceof HTMLInputElement && el.type === 'password') {
        return;
      }
      if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) {
        return;
      }
      const label = clip(labelOf(el));
      let step: string | undefined;
      if (label) {
        // Only a chosen option of a select is shown; typed text is never recorded.
        const chosen = el instanceof HTMLSelectElement ? clip(el.selectedOptions[0]?.text ?? '') : '';
        step = chosen ? `Selected ${label}: ${chosen}` : `Changed ${label}`;
      }
      this.record('input', `Changed field "${label || '(unlabelled)'}"`, Date.now(), step);
    } catch {
      /* ignore */
    }
  }

  private onNav(url: string): void {
    try {
      if (inPortal()) {
        return;
      }
      const hash = url.includes('#') ? url.slice(url.indexOf('#') + 1) : new URL(url).pathname;
      const path = hash.split('?')[0] || '/';
      this.record('navigation', `Navigated to ${path}`, Date.now(), `Opened ${pageNameOf(path)}`);
    } catch {
      /* ignore */
    }
  }
}
