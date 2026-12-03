import { Injectable, signal } from '@angular/core';

/** Delay multiplier applied to all mock latencies when fast mode is on. */
export const FAST_MODE_FACTOR = 0.3;

@Injectable({ providedIn: 'root' })
export class DemoSettingsService {
  readonly fastMode = signal(false);

  /** Returns the delay in ms, scaled by 0.3 when fast mode is on. */
  delay(ms: number): number {
    return this.fastMode() ? Math.round(ms * FAST_MODE_FACTOR) : ms;
  }

  setFastMode(value: boolean): void {
    this.fastMode.set(value);
  }
}
