import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { KNOWLEDGE_BASE } from '../data/knowledge-base';
import { KB_KEY } from './persistence';
import { KnowledgeRepositoryService } from './knowledge-repository.service';
import { MockKnowledgeService } from './mock-knowledge.service';

describe('KB-011 Unable to load custodians', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('is merged into an older stored KB without overwriting stored articles', () => {
    const older = KNOWLEDGE_BASE.filter((a) => a.id !== 'KB-011').map((a) =>
      a.id === 'KB-001' ? { ...a, title: 'Edited title' } : a,
    );
    localStorage.setItem(KB_KEY, JSON.stringify(older));
    const repo = TestBed.inject(KnowledgeRepositoryService);
    expect(repo.get('KB-011')?.status).toBe('approved');
    expect(repo.get('KB-001')?.title).toBe('Edited title');
    expect(JSON.parse(localStorage.getItem(KB_KEY) as string).some((a: { id: string }) => a.id === 'KB-011')).toBe(true);
  });

  it.each(['I am unable to load custodians', 'Unable to load custodian stats (E-4102)'])(
    'ranks KB-011 first as a high match for "%s"',
    (phrase) => {
      const results = TestBed.inject(MockKnowledgeService).search(phrase);
      expect(results[0].article.id).toBe('KB-011');
      expect(results[0].level).toBe('high');
    },
  );
});
