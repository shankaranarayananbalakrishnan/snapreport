import { Injectable, signal } from '@angular/core';
import { HoldDraft, LegalHold } from '../models/legal-hold.model';
import { loadJson, saveJson } from './persistence';

export const LEGAL_HOLDS_KEY = 'snapreport.legalHolds';
export const TOUR_PROMPT_KEY = 'snapreport.tourPromptSeen';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function now(): string {
  const d = new Date();
  return `${today()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Holds created through the Create Legal Hold flow. Newest first, persisted to localStorage. */
@Injectable({ providedIn: 'root' })
export class LegalHoldService {
  private readonly _created = signal<LegalHold[]>(this.load());
  readonly created = this._created.asReadonly();

  /** Matter and template chosen in the Create legal hold modal, read by the details page. */
  readonly context = signal<{ matter: string; template: string } | null>(null);

  private load(): LegalHold[] {
    const v = loadJson<unknown>(LEGAL_HOLDS_KEY, []);
    return Array.isArray(v) ? (v as LegalHold[]) : [];
  }

  /** Saves a hold as Planned (draft) or Issued. Returns the stored hold. */
  save(draft: HoldDraft, status: 'Planned' | 'Issued'): LegalHold {
    const id = Math.max(1000, ...this._created().map((h) => h.id)) + 1;
    const n = draft.custodians.length;
    const issued = status === 'Issued';
    const hold: LegalHold = {
      id,
      task: `LH-${id}`,
      name: draft.name.trim() || 'Untitled legal hold',
      status,
      matter: draft.matter,
      team: 'Litigation',
      custodian: [n, issued ? n : 0, 0, issued ? n : 0, 0],
      ncds: [draft.dataSources.length, 0, 0, 0, 0],
      updated: now(),
      starred: false,
      noAcknowledgement: draft.noAcknowledgement,
      issuedOn: issued ? today() : '',
    };
    this._created.update((l) => [hold, ...l]);
    saveJson(LEGAL_HOLDS_KEY, this._created());
    return hold;
  }

  /** Clears created holds (resetDemo). */
  reset(): void {
    this._created.set([]);
    this.context.set(null);
    try {
      localStorage.removeItem(LEGAL_HOLDS_KEY);
      localStorage.removeItem(TOUR_PROMPT_KEY);
    } catch {
      /* storage unavailable */
    }
  }
}
