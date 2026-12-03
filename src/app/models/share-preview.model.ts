import { AttachmentKind } from './report.model';

export interface ContextItem {
  id: string;
  label: string;
  source: AttachmentKind;
  /** Masked value; the raw value is never kept. */
  redactedValue: string;
  redactionCount: number;
}

export interface SharePreview {
  items: ContextItem[];
  totalRedactions: number;
  simulated: true;
}
