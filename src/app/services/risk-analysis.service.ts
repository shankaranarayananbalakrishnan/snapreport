import { Injectable } from '@angular/core';
import { actionLinesOf } from './action-recorder.service';
import { DiagnosticAttachment } from '../models/report.model';
import {
  AiPriority,
  AiRisk,
  AiRiskFactor,
  AiSeverity,
  TeamId,
  TicketCategory,
} from '../models/ticket.model';

export type AffectedScope = 'me' | 'team' | 'everyone';

export interface RiskInput {
  /** Description plus any chat answers, as free text. */
  description: string;
  blocking?: boolean | null;
  affected?: AffectedScope | null;
  /** True when the user has a workaround. */
  workaround?: boolean | null;
  category?: TicketCategory;
  attachments?: readonly DiagnosticAttachment[];
}

export interface RiskAnalysis {
  risk: AiRisk;
  etaHours: number;
  etaAt: string;
}

export const ETA_HOURS: Record<AiPriority, number> = { P1: 4, P2: 24, P3: 72, P4: 120 };

const HOUR_MS = 60 * 60 * 1000;
const BASELINE = 10;

const LEGAL_RE = /\b(legal hold|legal|litigation|compliance|data loss|lost data|deleted|disappear\w*|custodian|spoliation|retention)\b/i;
const SECURITY_RE = /\b(security|breach|unauthori[sz]ed|permission\w*|access denied|forbidden|password|sso|credential\w*|login|log in|sign in|mfa|403|401)\b/i;
const ERROR_CODE_RE = /\bE-\d{3,5}\b/i;
const INTEGRATION_RE = /\b(api|integration\w*|webhook\w*|sync\w*|connector|endpoint|timeout|502|503|504)\b/i;
const DATA_RE = /\b(upload\w*|export\w*|import\w*|database|missing|records?|duplicate\w*|storage|backup)\b/i;
const PERF_RE = /\b(slow\w*|dashboard|spinner|loading|performance|latency|freez\w*|crash\w*)\b/i;
const QA_RE = /\b(regression\w*|test(s|ing|ed)?|after (the |an? )?update\w*)\b/i;
const DEPLOY_RE = /\b(release\w*|deploy\w*|version|after (the |an? )?upgrade\w*)\b/i;

const BLOCKING_RE =
  /\b(can'?t work|cannot work|can not work|unable to|blocked|blocking|stuck|urgent|deadline|down)\b|\b(nobody|no one)\b[^.]*\bcan work\b/i;
const EVERYONE_RE = /\b(everyone|everybody|all users|entire org\w*|nobody|no one)\b/i;
const TEAM_RE = /\b(whole team|my team|the team|our team)\b/i;
const ONLY_ME_RE = /\bonly me\b/i;

/** Infers whether the user is blocked from free text. Null when there is no signal. */
export function inferBlocking(text: string): boolean | null {
  return BLOCKING_RE.test(text) ? true : null;
}

/** Infers who is affected from free text. Null when there is no signal. */
export function inferAffected(text: string): AffectedScope | null {
  if (ONLY_ME_RE.test(text)) return 'me';
  if (EVERYONE_RE.test(text)) return 'everyone';
  if (TEAM_RE.test(text)) return 'team';
  return null;
}

export function priorityForScore(score: number): AiPriority {
  return score >= 80 ? 'P1' : score >= 60 ? 'P2' : score >= 35 ? 'P3' : 'P4';
}

export function severityForPriority(priority: AiPriority): AiSeverity {
  return { P1: 'Critical', P2: 'High', P3: 'Medium', P4: 'Low' }[priority] as AiSeverity;
}

/** Deterministic, rule-based risk scoring. No real AI is involved. */
@Injectable({ providedIn: 'root' })
export class RiskAnalysisService {
  analyse(input: RiskInput, now: Date = new Date()): RiskAnalysis {
    const text = input.description ?? '';
    const factors: AiRiskFactor[] = [];
    const add = (label: string, weight: number, detail: string): void => {
      factors.push({ label, weight, detail });
    };

    const blocking = input.blocking ?? inferBlocking(text);
    const affected = input.affected ?? inferAffected(text);
    if (blocking) {
      add('Blocking', 25, 'The user cannot continue working.');
    }
    if (affected === 'everyone') {
      add('Users affected', 25, 'Everyone in the organisation is affected.');
    } else if (affected === 'team') {
      add('Users affected', 12, 'The user\'s team is affected.');
    }
    if (LEGAL_RE.test(text)) {
      add('Data loss / compliance', 20, 'Mentions data loss, legal hold or compliance.');
    }
    if (SECURITY_RE.test(text)) {
      add('Security / access', 15, 'Mentions security or access problems.');
    }
    const code = ERROR_CODE_RE.exec(text);
    if (code) {
      add('Error code', 10, `Error code ${code[0].toUpperCase()} reported.`);
    }
    let failed = 0;
    let has5xx = false;
    for (const a of input.attachments ?? []) {
      if (a.kind === 'har') {
        failed += Number(a.meta?.['failedRequests'] ?? 0) || 0;
        has5xx ||= /\b5\d\d\b/.test(String(a.meta?.['topFailure'] ?? ''));
      }
    }
    const recentError = actionLinesOf(input.attachments).some((l) => / error: /.test(l));
    if (recentError) {
      add('Recent error', 5, 'An error was recorded in the recent actions.');
    }
    if (failed > 0) {
      add('Failed requests', 5, `${failed} failed network request(s) in the HAR.`);
    }
    if (has5xx) {
      add('Server errors', 10, 'The HAR shows 5xx responses.');
    }
    if (input.workaround) {
      add('Workaround available', -10, 'The user has a workaround.');
    }

    const raw = BASELINE + factors.reduce((s, f) => s + f.weight, 0);
    const score = Math.max(0, Math.min(100, raw));
    const priority = priorityForScore(score);
    const top = [...factors]
      .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))
      .slice(0, 3)
      .map((f) => `${f.label} (${f.weight > 0 ? '+' : ''}${f.weight})`);
    const rationale =
      `Score ${score}/100 gives ${priority}.` +
      (top.length ? ` Main factors: ${top.join(', ')}.` : ' No elevated risk factors found.');
    const etaHours = ETA_HOURS[priority];
    const risk: AiRisk = {
      severity: severityForPriority(priority),
      priority,
      score,
      factors,
      rationale,
      suggestedTeam: this.suggestTeam(text, input.category),
      analysedAt: now.toISOString(),
    };
    return { risk, etaHours, etaAt: new Date(now.getTime() + etaHours * HOUR_MS).toISOString() };
  }

  suggestTeam(text: string, category?: TicketCategory): TeamId {
    if (LEGAL_RE.test(text)) return 'legal-hold';
    if (ERROR_CODE_RE.test(text) || INTEGRATION_RE.test(text) || category === 'Connectivity') {
      return 'integrations';
    }
    if (SECURITY_RE.test(text) || category === 'Authentication' || category === 'Access') {
      return 'security-access';
    }
    if (DATA_RE.test(text) || category === 'Data' || category === 'Uploads') return 'data-infra';
    if (PERF_RE.test(text) || category === 'Performance' || category === 'Compatibility') {
      return 'platform-eng';
    }
    if (DEPLOY_RE.test(text)) return 'deployment';
    if (QA_RE.test(text)) return 'qa';
    return 'support-l1';
  }
}
