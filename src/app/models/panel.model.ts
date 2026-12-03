export type PanelState = 'closed' | 'open' | 'minimised';
export type PanelTab = 'report' | 'reports';
/** The panel opens directly in the chat; diagnostics are collected inside it. */
export type FlowStep = 'chat';
/** Phases of the in-chat diagnostics card. */
export type ConsentPhase = 'consent' | 'capturing' | 'done';
export type ReportsView = { step: 'list' } | { step: 'details'; ticketId: string };

export interface StepGate {
  ok: boolean;
  /** Set when ok is false. */
  redirectTo?: FlowStep;
  /** Shown as an in-panel toast. */
  notice?: string;
}

export interface PillStatus {
  label: string;
  /** Capture, search or submit in progress. */
  busy: boolean;
  /** Something finished while minimised. Cleared on restore. */
  attention: boolean;
}
