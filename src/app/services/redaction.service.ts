import { Injectable } from '@angular/core';

export type RedactionKind = 'email' | 'token' | 'ip';

export interface RedactionFinding {
  kind: RedactionKind;
}

export interface RedactionResult {
  text: string;
  findings: RedactionFinding[];
}

interface RedactionPattern {
  kind: RedactionKind;
  re: RegExp;
  mask: string | ((match: string) => string);
}

const maskEmail = (m: string): string => `${m.charAt(0)}***@***`;

/** Order matters: tokens first so a token is not partially matched as an email. */
const PATTERNS: RedactionPattern[] = [
  {
    kind: 'token',
    re: /\b(?:Bearer\s+)?eyJ[\w-]+\.[\w-]+\.[\w-]+\b|\bBearer\s+[A-Za-z0-9._~+/-]{12,}=*|\b(?:sk|pk|api|tok)[_-][A-Za-z0-9]{12,}\b/gi,
    mask: '[REDACTED_TOKEN]',
  },
  { kind: 'email', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, mask: maskEmail },
  {
    kind: 'ip',
    re: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g,
    mask: '[REDACTED_IP]',
  },
];

@Injectable({ providedIn: 'root' })
export class RedactionService {
  /** Masks tokens, emails and IPv4 addresses. Idempotent; clean text is returned unchanged. */
  redact(text: string): RedactionResult {
    let out = text;
    const findings: RedactionFinding[] = [];
    for (const p of PATTERNS) {
      out = out.replace(p.re, (m) => {
        findings.push({ kind: p.kind });
        return typeof p.mask === 'string' ? p.mask : p.mask(m);
      });
    }
    return { text: out, findings };
  }
}
