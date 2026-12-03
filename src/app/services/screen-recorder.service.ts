import { Injectable, signal } from '@angular/core';
import { Observable } from 'rxjs';

export const MAX_RECORDING_MS = 60_000;

export interface RecordedVideo {
  url: string;
  sizeBytes: number;
  durationMs: number;
  mimeType: string;
}

export interface RecordingResult {
  video: RecordedVideo | null;
  /** Inline note shown when no video was produced. */
  note?: string;
}

/** Real screen video via getDisplayMedia + MediaRecorder (Chrome/Edge). Falls back to no video. */
@Injectable({ providedIn: 'root' })
export class ScreenRecorderService {
  /** Hooks set by the panel service (avoids a circular dependency). */
  onRecordingStarted: (() => void) | null = null;
  onRecordingEnded: (() => void) | null = null;

  /** True while a recording is running (drives the floating bar). */
  readonly recording = signal(false);
  readonly elapsedMs = signal(0);
  private stopFn: (() => void) | null = null;

  get supported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      typeof navigator.mediaDevices?.getDisplayMedia === 'function' &&
      typeof MediaRecorder !== 'undefined'
    );
  }

  /** Ends the recording normally; the video is then built and emitted. */
  stop(): void {
    this.stopFn?.();
  }

  /** Emits one result when recording ends. Unsubscribing aborts and discards. */
  record(): Observable<RecordingResult> {
    return new Observable<RecordingResult>((sub) => {
      if (!this.supported) {
        sub.next({ video: null, note: 'Screen recording is not supported in this browser, so no video is attached.' });
        sub.complete();
        return;
      }
      let stream: MediaStream | null = null;
      let recorder: MediaRecorder | null = null;
      let tick: ReturnType<typeof setInterval> | null = null;
      let cap: ReturnType<typeof setTimeout> | null = null;
      let aborted = false;
      let finished = false;
      const chunks: Blob[] = [];
      let startedAt = 0;

      const cleanup = (): void => {
        if (tick) clearInterval(tick);
        if (cap) clearTimeout(cap);
        tick = cap = null;
        stream?.getTracks().forEach((t) => t.stop());
        this.recording.set(false);
        this.stopFn = null;
      };
      const finish = (result: RecordingResult): void => {
        if (finished) return;
        finished = true;
        cleanup();
        this.onRecordingEnded?.();
        sub.next(result);
        sub.complete();
      };

      navigator.mediaDevices
        .getDisplayMedia({ video: true, audio: false, preferCurrentTab: true } as DisplayMediaStreamOptions)
        .then((s) => {
          if (aborted) {
            s.getTracks().forEach((t) => t.stop());
            return;
          }
          stream = s;
          const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) =>
            MediaRecorder.isTypeSupported?.(m),
          );
          recorder = new MediaRecorder(s, mime ? { mimeType: mime } : undefined);
          recorder.ondataavailable = (e) => {
            if (e.data && e.data.size > 0) chunks.push(e.data);
          };
          recorder.onerror = () => finish({ video: null, note: 'Screen recording failed, so no video is attached.' });
          recorder.onstop = () => {
            if (aborted || finished) return;
            const durationMs = Math.min(Date.now() - startedAt, MAX_RECORDING_MS);
            const blob = new Blob(chunks, { type: 'video/webm' });
            if (blob.size === 0) {
              finish({ video: null, note: 'Nothing was recorded, so no video is attached.' });
              return;
            }
            finish({ video: { url: URL.createObjectURL(blob), sizeBytes: blob.size, durationMs, mimeType: 'video/webm' } });
          };
          // The user ending the share from the browser bar also stops the recording.
          s.getVideoTracks()[0]?.addEventListener('ended', () => this.stopFn?.());
          this.stopFn = () => {
            if (recorder && recorder.state !== 'inactive') recorder.stop();
          };
          startedAt = Date.now();
          this.elapsedMs.set(0);
          this.recording.set(true);
          tick = setInterval(() => this.elapsedMs.set(Date.now() - startedAt), 250);
          cap = setTimeout(() => this.stopFn?.(), MAX_RECORDING_MS);
          recorder.start(1000);
          this.onRecordingStarted?.();
        })
        .catch(() => {
          finish({ video: null, note: 'Screen recording was cancelled or unavailable, so no video is attached.' });
        });

      return () => {
        aborted = true;
        if (recorder && recorder.state !== 'inactive') {
          recorder.onstop = null;
          recorder.stop();
        }
        if (!finished) {
          finished = true;
          cleanup();
        }
      };
    });
  }
}
