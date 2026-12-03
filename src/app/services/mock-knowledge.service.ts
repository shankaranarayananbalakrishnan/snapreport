import { Injectable, inject } from '@angular/core';
import { Observable, concat, map, timer } from 'rxjs';
import { KEYWORD_WEIGHT_OVERRIDES, STOP_WORDS } from '../data/knowledge-base';
import {
  KnowledgeArticle,
  MatchLevel,
  SearchProgress,
  SearchResult,
} from '../models/knowledge-article.model';
import { DemoSettingsService } from './demo-settings.service';
import { KnowledgeRepositoryService } from './knowledge-repository.service';

/** Minimum score for an article to be returned. */
export const MIN_SCORE = 2;
/** Reference score used to normalize relevance when the best score is low. */
export const HIGH_REF = 6;
/** Minimum raw score for a "high" match. */
export const HIGH_THRESHOLD = 5;
/** Maximum number of results returned. */
export const MAX_RESULTS = 3;
/** Delay between simulated AI stages, in ms (before fast-mode scaling). */
export const STAGE_DELAY_MS = 900;

const PHRASE_WEIGHT = 3;
const WORD_WEIGHT = 2;
const TITLE_TOKEN_WEIGHT = 0.5;

export const STAGE_LABELS = [
  'Understanding your issue...',
  'Searching the knowledge centre...',
  'Finding relevant solutions...',
] as const;

/** Lowercases, replaces non-alphanumerics with spaces and collapses whitespace. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Splits normalized text into a set of meaningful tokens (no stop words, length > 1). */
export function tokenize(normalized: string): Set<string> {
  if (normalized.length === 0) {
    return new Set();
  }
  return new Set(normalized.split(' ').filter((t) => t.length > 1 && !STOP_WORDS.has(t)));
}

/** Scores one article against a normalized description and its tokens. */
export function scoreArticle(
  normText: string,
  tokens: ReadonlySet<string>,
  article: KnowledgeArticle,
): { score: number; matched: string[] } {
  let score = 0;
  const matched: string[] = [];

  for (const kw of article.keywords) {
    const k = normalize(kw);
    if (k.length === 0) {
      continue;
    }
    const isPhrase = k.includes(' ');
    const weight = KEYWORD_WEIGHT_OVERRIDES[k] ?? (isPhrase ? PHRASE_WEIGHT : WORD_WEIGHT);
    const hit = isPhrase ? ` ${normText} `.includes(` ${k} `) : tokens.has(k);
    if (hit) {
      score += weight;
      matched.push(kw);
    }
  }

  const titleWords = new Set(normalize(article.title).split(' '));
  for (const t of tokens) {
    if (titleWords.has(t)) {
      score += TITLE_TOKEN_WEIGHT;
    }
  }

  return { score, matched };
}

@Injectable({ providedIn: 'root' })
export class MockKnowledgeService {
  private readonly settings = inject(DemoSettingsService);
  private readonly repository = inject(KnowledgeRepositoryService);

  /** Pure, synchronous keyword search. */
  search(description: string): SearchResult[] {
    const norm = normalize(description);
    if (norm.length === 0) {
      return [];
    }
    const tokens = tokenize(norm);

    const scored: { article: KnowledgeArticle; score: number; matched: string[] }[] = [];
    for (const article of this.repository.approved()) {
      const { score, matched } = scoreArticle(norm, tokens, article);
      if (score >= MIN_SCORE) {
        scored.push({ article, score, matched });
      }
    }

    scored.sort(
      (a, b) =>
        b.score - a.score ||
        a.article.estimatedResolutionMinutes - b.article.estimatedResolutionMinutes ||
        (a.article.id < b.article.id ? -1 : a.article.id > b.article.id ? 1 : 0),
    );

    const top = scored.slice(0, MAX_RESULTS);
    if (top.length === 0) {
      return [];
    }

    const best = top[0].score;
    return top.map((r): SearchResult => {
      const level: MatchLevel =
        r.score >= HIGH_THRESHOLD && r.score >= 0.6 * best ? 'high' : 'related';
      return {
        article: r.article,
        score: r.score,
        relevance: Math.min(1, r.score / Math.max(best, HIGH_REF)),
        level,
        matchedTerms: r.matched,
      };
    });
  }

  /**
   * Emits three stage events about 900 ms apart (scaled by fast mode), then a terminal
   * event with the results. Unsubscribing cancels all pending timers.
   */
  searchWithProgress(description: string): Observable<SearchProgress> {
    const step = (): number => this.settings.delay(STAGE_DELAY_MS);
    const stages = STAGE_LABELS.map((label, i) =>
      timer(i === 0 ? 0 : step()).pipe(
        map((): SearchProgress => ({ done: false, stage: i as 0 | 1 | 2, label })),
      ),
    );
    const terminal = timer(step()).pipe(
      map((): SearchProgress => ({ done: true, results: this.search(description) })),
    );
    return concat(...stages, terminal);
  }

  getArticle(id: string): KnowledgeArticle | undefined {
    return this.repository.get(id);
  }

  getAll(): KnowledgeArticle[] {
    return [...this.repository.all()];
  }
}
