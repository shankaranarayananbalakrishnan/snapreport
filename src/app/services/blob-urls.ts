import { DiagnosticAttachment } from '../models/report.model';

/** Object URLs owned by submitted tickets. They stay valid for the session and are never persisted. */
const retained = new Set<string>();

export function retainBlobUrl(url: string | undefined): void {
  if (url?.startsWith('blob:')) {
    retained.add(url);
  }
}

function revoke(url: string): void {
  try {
    URL.revokeObjectURL(url);
  } catch {
    /* ignore */
  }
}

/** Revokes blob URLs of video attachments, except those retained by a submitted ticket. */
export function revokeAttachmentUrls(list: readonly DiagnosticAttachment[]): void {
  for (const a of list) {
    if (a.kind === 'video' && a.previewUrl?.startsWith('blob:') && !retained.has(a.previewUrl)) {
      revoke(a.previewUrl);
    }
  }
}

export function revokeAllRetained(): void {
  retained.forEach(revoke);
  retained.clear();
}
