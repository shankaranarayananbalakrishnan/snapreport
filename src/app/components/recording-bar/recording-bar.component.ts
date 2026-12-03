import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MAX_RECORDING_MS, ScreenRecorderService } from '../../services/screen-recorder.service';

/** Small floating bar shown while the screen is being recorded. */
@Component({
  selector: 'sr-recording-bar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (recorder.recording()) {
      <div class="bar" role="status" aria-label="Screen recording in progress">
        <span class="dot" aria-hidden="true"></span>
        <span class="time">{{ label() }}</span>
        <button type="button" class="stop" (click)="recorder.stop()">Stop</button>
      </div>
    }
  `,
  styles: `
    .bar {
      position: fixed;
      left: 50%;
      bottom: 16px;
      transform: translateX(-50%);
      z-index: 2000;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 14px;
      border-radius: 999px;
      background: var(--sr-text);
      color: #fff;
      font-size: 13px;
      box-shadow: var(--sr-shadow);
    }
    .dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: #ef4444;
    }
    .time {
      font-variant-numeric: tabular-nums;
    }
    .stop {
      padding: 4px 12px;
      border: 0;
      border-radius: 999px;
      background: #ef4444;
      color: #fff;
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
  `,
})
export class RecordingBarComponent {
  protected readonly recorder = inject(ScreenRecorderService);
  protected readonly label = computed(() => {
    const s = Math.floor(this.recorder.elapsedMs() / 1000);
    const cap = MAX_RECORDING_MS / 1000;
    const f = (n: number): string => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
    return `${f(s)} / ${f(cap)}`;
  });
}
