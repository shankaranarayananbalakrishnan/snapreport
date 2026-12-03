import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { DiagnosticAttachment } from '../models/report.model';
import { AttachmentStoreService } from '../services/attachment-store.service';
import { AttachmentCardComponent, attachmentDownloadName } from './attachment-card.component';

function att(over: Partial<DiagnosticAttachment>): DiagnosticAttachment {
  return {
    id: 'a1',
    kind: 'screenshot',
    fileName: 'shot',
    sizeBytes: 2048,
    capturedAt: '2026-03-12T10:00:00.000Z',
    mimeType: 'image/png',
    meta: {},
    simulated: false,
    ...over,
  };
}

describe('AttachmentCardComponent downloads', () => {
  const cases: [Partial<DiagnosticAttachment>, string][] = [
    [{ kind: 'screenshot', fileName: 'screenshot_1.png', mimeType: 'image/png' }, 'screenshot_1.png'],
    [{ kind: 'screenshot', fileName: 'photo.jpeg', mimeType: 'image/jpeg' }, 'photo.jpg'],
    [{ kind: 'video', fileName: 'rec_1.webm', mimeType: 'video/webm;codecs=vp9' }, 'rec_1.webm'],
    [{ kind: 'har', fileName: 'session_1.har', mimeType: 'application/json', harJson: '{}' }, 'session_1.har'],
  ];

  it.each(cases)('renders a Download button and correct extension for %o', (over, expected) => {
    const fixture = TestBed.createComponent(AttachmentCardComponent);
    fixture.componentRef.setInput('attachment', att(over));
    fixture.detectChanges();
    const btn = (fixture.nativeElement as HTMLElement).querySelector('button.dl');
    expect(btn).toBeTruthy();
    expect(btn?.getAttribute('aria-label')).toBe(`Download ${expected}`);
    expect(attachmentDownloadName(att(over))).toBe(expected);
  });

  it('falls back quietly when IndexedDB is unavailable', async () => {
    const store = TestBed.inject(AttachmentStoreService);
    if (!store.available) {
      expect(await store.put('x', new Blob(['x']), 'x.png')).toBe(false);
      expect(await store.get('x')).toBeUndefined();
      expect(await store.getUrl('x')).toBeUndefined();
    }
  });

  it('shows "File no longer available" when a stored blob is missing', async () => {
    const fixture = TestBed.createComponent(AttachmentCardComponent);
    fixture.componentRef.setInput('attachment', att({ stored: true, live: true }));
    fixture.detectChanges();
    await new Promise((r) => setTimeout(r, 10));
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('File no longer available');
  });
});
