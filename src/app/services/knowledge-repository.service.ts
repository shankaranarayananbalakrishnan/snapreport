import { Injectable, computed, signal } from '@angular/core';
import { KNOWLEDGE_BASE } from '../data/knowledge-base';
import { ArticleStatus, KnowledgeArticle } from '../models/knowledge-article.model';
import { KB_KEY, loadJson, onStorageChange, saveJson } from './persistence';

function seed(): KnowledgeArticle[] {
  return KNOWLEDGE_BASE.map((a) => structuredClone(a) as KnowledgeArticle);
}

function isArticle(value: unknown): value is KnowledgeArticle {
  const a = value as Partial<KnowledgeArticle> | null;
  return (
    !!a &&
    typeof a === 'object' &&
    typeof a.id === 'string' &&
    typeof a.title === 'string' &&
    typeof a.status === 'string' &&
    Array.isArray(a.keywords) &&
    Array.isArray(a.symptoms) &&
    Array.isArray(a.workaround) &&
    Array.isArray(a.approvers)
  );
}

/** Signal store of knowledge articles, seeded from the static KB and persisted under `snapreport.kb`. */
@Injectable({ providedIn: 'root' })
export class KnowledgeRepositoryService {
  private readonly _articles = signal<KnowledgeArticle[]>(this.load());

  constructor() {
    onStorageChange(KB_KEY, () => this._articles.set(this.load()));
  }

  /** All articles regardless of status. */
  readonly all = this._articles.asReadonly();
  /** Only articles that the matcher may return. */
  readonly approved = computed(() => this._articles().filter((a) => a.status === 'approved'));

  get(id: string): KnowledgeArticle | undefined {
    return this._articles().find((a) => a.id === id);
  }

  create(article: KnowledgeArticle): KnowledgeArticle {
    this.commit([...this._articles(), article]);
    return article;
  }

  /** Merges a patch into an existing article. Returns the result, or undefined for an unknown id. */
  update(id: string, patch: Partial<Omit<KnowledgeArticle, 'id'>>): KnowledgeArticle | undefined {
    let updated: KnowledgeArticle | undefined;
    const next = this._articles().map((a) => {
      if (a.id !== id) {
        return a;
      }
      updated = { ...a, ...patch, id };
      return updated;
    });
    if (updated) {
      this.commit(next);
    }
    return updated;
  }

  setStatus(id: string, status: ArticleStatus): KnowledgeArticle | undefined {
    return this.update(id, { status });
  }

  /** Restores the seed articles and persists them. */
  reset(): void {
    this.commit(seed());
  }

  private commit(articles: KnowledgeArticle[]): void {
    this._articles.set(articles);
    saveJson(KB_KEY, articles);
  }

  private load(): KnowledgeArticle[] {
    const stored = loadJson<unknown>(KB_KEY, null);
    if (stored === null) {
      return seed();
    }
    if (Array.isArray(stored) && stored.length > 0 && stored.every(isArticle)) {
      const ids = new Set(stored.map((a) => a.id));
      const missing = seed().filter((a) => !ids.has(a.id));
      if (missing.length === 0) {
        return stored;
      }
      const merged = [...stored, ...missing];
      saveJson(KB_KEY, merged);
      return merged;
    }
    console.warn(`[SnapReport] Stored "${KB_KEY}" is invalid; using the seed knowledge base.`);
    return seed();
  }
}
