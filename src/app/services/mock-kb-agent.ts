import { Injectable } from '@angular/core';
import { KbDraftContent, KbRevision, PreCheckReport } from '../models/kb-curation.model';
import { ArticleCategory, KnowledgeArticle } from '../models/knowledge-article.model';
import { Ticket } from '../models/ticket.model';
import { RedactionKind, RedactionService } from './redaction.service';

export const NO_SIGNATURE_PLACEHOLDER = 'No error signature captured';
export const NO_WORKAROUND_PLACEHOLDER = 'Add workaround from the fix post';

export const DUPLICATE_THRESHOLD = 0.6;
export const SIMILAR_THRESHOLD = 0.35;

const ERROR_CODE_RE = /\b[A-Z]{1,4}-\d{3,6}\b/;
const DEFAULT_ESTIMATE_MINUTES = 15;

const ARTICLE_CATEGORIES: ArticleCategory[] = [
  'Authentication',
  'Performance',
  'Data',
  'Connectivity',
  'Access',
  'Uploads',
  'Compatibility',
  'Session',
];

/** Lowercase alphanumeric tokens of a text. */
export function tokenize(text: string): Set<string> {
  return new Set((text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((t) => t.length > 0));
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

function splitSteps(body: string): string[] {
  return body
    .split(/\r?\n+/)
    .map((l) => l.replace(/^\s*(?:\d+[.)]|[-*•])\s*/, '').trim())
    .filter((l) => l.length > 0);
}

/** Deterministic stand-in for the KB-drafting agent. */
@Injectable({ providedIn: 'root' })
export class MockKbAgent {
  draft(
    ticket: Ticket,
    previousRevision?: KbRevision | null,
    redraftReason?: string | null,
  ): KbDraftContent {
    const text = `${ticket.title}\n${ticket.description}`;
    const har = ticket.attachments.find((a) => a.kind === 'har');
    const topFailure = har?.meta?.['topFailure'];
    const code = ERROR_CODE_RE.exec(text)?.[0];
    const signature =
      typeof topFailure === 'string' && topFailure.trim()
        ? topFailure.trim()
        : (code ?? NO_SIGNATURE_PLACEHOLDER);

    const fixPost = [...ticket.comments].reverse().find((c) => c.kind === 'fix');
    const res = ticket.resolution;
    const steps = res ? splitSteps(res.fix) : fixPost ? splitSteps(fixPost.body) : [];
    const workaround = steps.length > 0 ? steps : [NO_WORKAROUND_PLACEHOLDER];
    // Files changed, PR link and preventive actions are internal and never reach the article.
    const issueBase = ticket.description.trim() ? `${ticket.title}. ${ticket.description}` : ticket.title;
    const issue = res?.rca ? `${issueBase} Root cause: ${res.rca}` : issueBase;

    const keywords: string[] = [];
    const addKeyword = (k: string | undefined): void => {
      const v = k?.trim().toLowerCase();
      if (v && !keywords.includes(v)) keywords.push(v);
    };
    addKeyword(ticket.title);
    if (signature !== NO_SIGNATURE_PLACEHOLDER) addKeyword(signature);
    addKeyword(code);

    const category: ArticleCategory =
      previousRevision?.content.category ??
      (ARTICLE_CATEGORIES.includes(ticket.category as ArticleCategory)
        ? (ticket.category as ArticleCategory)
        : 'Data');

    return {
      title: ticket.title,
      issue,
      signature,
      workaround,
      affectedVersion: res?.fixVersion ? `${ticket.productVersion} (fixed in ${res.fixVersion})` : ticket.productVersion,
      keywords,
      category,
      estimatedResolutionMinutes:
        previousRevision?.content.estimatedResolutionMinutes ?? DEFAULT_ESTIMATE_MINUTES,
    };
  }
}

/**
 * Redacts every draft field and flags duplicate (>= 0.60) and similar (>= 0.35) articles by Jaccard
 * token similarity. Deterministic; candidates are sorted by similarity descending.
 */
export function precheck(
  content: KbDraftContent,
  existing: KnowledgeArticle[],
  redaction: RedactionService,
): { content: KbDraftContent; report: PreCheckReport } {
  const counts = new Map<RedactionKind, number>();
  const clean = (value: string): string => {
    const r = redaction.redact(value);
    for (const f of r.findings) counts.set(f.kind, (counts.get(f.kind) ?? 0) + 1);
    return r.text;
  };

  const cleaned: KbDraftContent = {
    ...content,
    title: clean(content.title),
    issue: clean(content.issue),
    signature: clean(content.signature),
    workaround: content.workaround.map(clean),
    keywords: content.keywords.map(clean),
  };

  const draftTokens = tokenize(`${cleaned.title} ${cleaned.issue} ${cleaned.signature}`);
  const duplicates: PreCheckReport['duplicates'] = [];
  for (const a of existing) {
    if (a.status === 'retired') continue;
    const similarity = jaccard(draftTokens, tokenize(`${a.title} ${a.problem} ${a.signature ?? ''}`));
    if (similarity >= DUPLICATE_THRESHOLD) {
      duplicates.push({ articleId: a.id, title: a.title, similarity, level: 'duplicate' });
    } else if (similarity >= SIMILAR_THRESHOLD) {
      duplicates.push({ articleId: a.id, title: a.title, similarity, level: 'similar' });
    }
  }
  duplicates.sort((x, y) => y.similarity - x.similarity || x.articleId.localeCompare(y.articleId));

  const redactions = [...counts.entries()].map(([kind, count]) => ({ kind, count }));
  const totalRedactions = redactions.reduce((n, r) => n + r.count, 0);
  return { content: cleaned, report: { redactions, totalRedactions, duplicates } };
}
