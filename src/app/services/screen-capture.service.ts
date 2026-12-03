import { Injectable } from '@angular/core';

export interface LiveScreenshot {
  dataUrl: string;
  sizeBytes: number;
  width: number;
  height: number;
}

/** Body class that hides the SnapReport panel and pill (see styles.scss) while a frame is grabbed. */
export const CAPTURING_CLASS = 'sr-capturing';

const nextFrame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Real screenshot via getDisplayMedia (Chrome/Edge). Resolves null when unavailable, cancelled or failed. */
@Injectable({ providedIn: 'root' })
export class ScreenCaptureService {
  get supported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function';
  }

  async capture(): Promise<LiveScreenshot | null> {
    if (!this.supported) {
      return null;
    }
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
        preferCurrentTab: true,
        selfBrowserSurface: 'include',
      } as DisplayMediaStreamOptions);

      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      await video.play();
      if (!video.videoWidth) {
        await new Promise<void>((resolve) => video.addEventListener('loadedmetadata', () => resolve(), { once: true }));
      }

      // Hide the panel so it is not in the image, then let the browser repaint.
      document.body.classList.add(CAPTURING_CLASS);
      await nextFrame();
      await nextFrame();
      await wait(150);

      const width = video.videoWidth;
      const height = video.videoHeight;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx || !width || !height) {
        return null;
      }
      ctx.drawImage(video, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/png');
      const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
      const sizeBytes = Math.floor((base64.length * 3) / 4) - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);
      return { dataUrl, sizeBytes, width, height };
    } catch {
      return null;
    } finally {
      document.body.classList.remove(CAPTURING_CLASS);
      stream?.getTracks().forEach((t) => t.stop());
    }
  }
}
