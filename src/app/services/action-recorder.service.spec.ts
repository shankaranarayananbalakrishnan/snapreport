import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { ActionRecorderService } from './action-recorder.service';
import { ContextCaptureService } from './context-capture.service';

describe('ActionRecorderService', () => {
  it('records clicks and navigation, skips panel clicks and password changes', () => {
    const rec = TestBed.inject(ActionRecorderService);
    rec.clear();
    rec.start();
    const btn = document.createElement('button');
    btn.textContent = 'Save';
    document.body.appendChild(btn);
    btn.click();
    const panel = document.createElement('sr-snapreport-panel');
    const inner = document.createElement('button');
    inner.textContent = 'Inside';
    panel.appendChild(inner);
    document.body.appendChild(panel);
    inner.click();
    const pw = document.createElement('input');
    pw.type = 'password';
    pw.value = 'hunter2';
    document.body.appendChild(pw);
    pw.dispatchEvent(new Event('change', { bubbles: true }));
    window.dispatchEvent(new HashChangeEvent('hashchange', { newURL: 'http://x/#/dashboard' }));
    const text = rec.entries().map((e) => `${e.type}:${e.description}`).join('\n');
    expect(text).toContain('click:Clicked button "Save"');
    expect(text).toContain('navigation:Navigated to /dashboard');
    expect(text).not.toContain('Inside');
    expect(text).not.toContain('hunter2');
    expect(rec.entries().some((e) => e.type === 'input')).toBe(false);
    [btn, panel, pw].forEach((n) => n.remove());
  });

  it('keeps at most 50 entries and builds a redacted snapshot', () => {
    const rec = TestBed.inject(ActionRecorderService);
    rec.clear();
    for (let i = 0; i < 60; i++) rec.record('click', `Clicked ${i}`);
    expect(rec.entryCount).toBe(50);
    rec.record('error', 'Failed for alex@acme.example');
    const snap = TestBed.inject(ContextCaptureService).buildActions();
    expect(snap?.entries).toBe(50);
    expect(snap?.json).not.toContain('alex@acme.example');
  });
});
