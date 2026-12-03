import { Injectable, signal } from '@angular/core';
import { SearchResult } from '../models/knowledge-article.model';
import { ConsentChoice, DiagnosticAttachment, ReportDraft } from '../models/report.model';

import { revokeAttachmentUrls } from './blob-urls';

function emptyDraft(): ReportDraft {
  return {
    description: '',
    consent: null,
    attachments: [],
    removedAttachments: [],
    searchResults: [],
    searchedDescription: null,
    selectedArticleId: null,
    triedArticleIds: [],
  };
}

/** In-memory state of the report being composed. Never persisted. */
@Injectable({ providedIn: 'root' })
export class ReportDraftStore {
  private readonly _draft = signal<ReportDraft>(emptyDraft());

  readonly draft = this._draft.asReadonly();

  setDescription(text: string): void {
    this._draft.update((d) => ({ ...d, description: text }));
  }

  setConsentAndAttachments(consent: ConsentChoice, attachments: DiagnosticAttachment[]): void {
    this._draft.update((d) => ({
      ...d,
      consent: { ...consent },
      attachments: [...attachments],
      removedAttachments: [],
    }));
  }

  setSearchResults(results: SearchResult[]): void {
    this._draft.update((d) => ({
      ...d,
      searchResults: [...results],
      searchedDescription: d.description,
    }));
  }

  selectArticle(id: string | null): void {
    this._draft.update((d) => ({ ...d, selectedArticleId: id }));
  }

  /** Moves the attachment to the removed list so it can be restored. Unknown IDs are ignored. */
  removeAttachment(id: string): void {
    this._draft.update((d) => {
      const target = d.attachments.find((a) => a.id === id);
      if (!target) {
        return d;
      }
      return {
        ...d,
        attachments: d.attachments.filter((a) => a.id !== id),
        removedAttachments: [...d.removedAttachments, target],
      };
    });
  }

  /** Restores the most recently removed attachment. No-op when nothing was removed. */
  restoreLastRemoved(): void {
    this._draft.update((d) => {
      if (d.removedAttachments.length === 0) {
        return d;
      }
      const restored = d.removedAttachments[d.removedAttachments.length - 1];
      return {
        ...d,
        attachments: [...d.attachments, restored],
        removedAttachments: d.removedAttachments.slice(0, -1),
      };
    });
  }

  reset(): void {
    const d = this._draft();
    revokeAttachmentUrls([...d.attachments, ...d.removedAttachments]);
    this._draft.set(emptyDraft());
  }
}
