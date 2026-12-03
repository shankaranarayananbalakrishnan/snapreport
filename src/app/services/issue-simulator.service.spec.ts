import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IssueSimulatorService } from './issue-simulator.service';
import { NetworkRecorderService } from './network-recorder.service';

describe('IssueSimulatorService', () => {
  let sim: IssueSimulatorService;
  const realFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn(() => Promise.resolve(new Response('', { status: 404 }))) as typeof fetch;
    sim = TestBed.inject(IssueSimulatorService);
  });
  afterEach(() => {
    sim.clear();
    globalThis.fetch = realFetch;
    vi.restoreAllMocks();
  });

  it('sets the expected UI state for each item and clears it', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    sim.run('api500');
    expect(sim.syncError()).toBe('Legal hold sync failed (HTTP 500). Error E-5521.');
    sim.run('timeout');
    expect(sim.offline()).toBe(true);
    expect(sim.retryDisabled()).toBe(true);
    sim.run('error');
    expect(sim.errorAlert()).toContain('E-4102');
    sim.run('slow');
    expect(sim.loading()).toBe(true);
    sim.run('session');
    expect(sim.sessionExpired()).toBe(true);
    sim.run('jsError');
    expect(sim.crashId()).toMatch(/^COR-/);
    expect(console.error).toHaveBeenCalled();

    sim.clear();
    expect(sim.syncError()).toBe('');
    expect(sim.offline()).toBe(false);
    expect(sim.errorAlert()).toBe('');
    expect(sim.loading()).toBe(false);
    expect(sim.sessionExpired()).toBe(false);
    expect(sim.crashId()).toBe('');
  });

  it('records a 500 entry in the network recorder', async () => {
    const rec = TestBed.inject(NetworkRecorderService);
    sim.run('api500');
    await vi.waitFor(() => expect(rec.entries().some((e) => e.status === 500)).toBe(true));
  });
});
