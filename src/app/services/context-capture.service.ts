import { Injectable, inject } from '@angular/core';
import { SAMPLE_HAR_CONTEXT, SAMPLE_SCREENSHOT_CONTEXT } from '../data/mock-diagnostics';
import { ConsentChoice } from '../models/report.model';
import { ContextItem, SharePreview } from '../models/share-preview.model';
import { ActionRecorderService } from './action-recorder.service';
import { NetworkRecorderService } from './network-recorder.service';
import { RedactionService } from './redaction.service';

@Injectable({ providedIn: 'root' })
export class ContextCaptureService {
  private readonly redaction = inject(RedactionService);
  private readonly network = inject(NetworkRecorderService);
  private readonly actions = inject(ActionRecorderService);

  /**
   * Builds the simulated share preview. Only consented kinds produce items, and only
   * masked values and redaction counts are stored; raw text is discarded.
   */
  buildSharePreview(consent: ConsentChoice): SharePreview {
    const items: ContextItem[] = [];
    if (consent.screenshot) {
      items.push(this.buildItem('ctx-screenshot', 'Screenshot context', 'screenshot', SAMPLE_SCREENSHOT_CONTEXT));
    }
    if (consent.har) {
      const real = this.network.entryCount > 0;
      items.push(
        this.buildItem(
          'ctx-har',
          real ? 'Network log (HAR) from this page, top failures first' : 'Network log (HAR) context',
          'har',
          real ? this.network.summaryLines().join('\n') : SAMPLE_HAR_CONTEXT,
        ),
      );
    }
    if (consent.video) {
      items.push(
        this.buildItem(
          'ctx-video',
          'Screen recording',
          'video',
          'Your screen will be recorded for up to 60 seconds. You can stop at any time and review the video before submitting.',
        ),
      );
    }
    if (consent.actions) {
      const lines = this.actionLines(8);
      items.push(
        this.buildItem(
          'ctx-actions',
          'Recent actions (clicks, page changes, error messages; never typed text)',
          'actions',
          lines.length ? lines.join('\n') : 'No recent actions recorded yet.',
        ),
      );
    }
    const totalRedactions = items.reduce((sum, item) => sum + item.redactionCount, 0);
    return { items, totalRedactions, simulated: true };
  }

  /** Last max recorded actions as plain lines (unredacted; callers redact). */
  actionLines(max = 50): string[] {
    return this.actions
      .entries()
      .slice(-max)
      .map((e) => `[${new Date(e.at).toISOString()}] ${e.type}: ${e.description}`);
  }

  /** Last max meaningful steps (e.g. `Clicked "Next"`), redacted, oldest first. */
  actionSteps(max = 5): string[] {
    return this.actions.steps(max).map((s) => this.redaction.redact(s).text);
  }

  /** Snapshots the action buffer, redacted. Null when nothing was recorded. */
  buildActions(): { json: string; sizeBytes: number; entries: number; durationMs: number; lines: string[] } | null {
    const list = this.actions.entries();
    if (list.length === 0) {
      return null;
    }
    const red = (s: string): string => this.redaction.redact(s).text;
    const entries = list.map((e) => ({
      timestamp: new Date(e.at).toISOString(),
      type: e.type,
      description: red(e.description),
    }));
    const json = JSON.stringify({ recentActions: entries }, null, 2);
    return {
      json,
      sizeBytes: new Blob([json]).size,
      entries: entries.length,
      durationMs: list[list.length - 1].at - list[0].at,
      lines: this.actionSteps(50),
    };
  }

  private buildItem(
    id: string,
    label: string,
    source: ContextItem['source'],
    raw: string,
  ): ContextItem {
    const result = this.redaction.redact(raw);
    return { id, label, source, redactedValue: result.text, redactionCount: result.findings.length };
  }
}
