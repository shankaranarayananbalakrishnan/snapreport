import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { lastValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from './app';
import { routes } from './app.routes';
import { ActionRecorderService } from './services/action-recorder.service';
import { AiAssistantService } from './services/ai-assistant.service';
import { DemoSettingsService } from './services/demo-settings.service';
import { MockReportService } from './services/mock-report.service';

const NO_MATCH = 'Invoice sync fails with E-5521, nobody on the team can work';

describe('Recent actions in the auto-drafted ticket', () => {
  let bot: AiAssistantService;
  let nodes: HTMLElement[] = [];

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [App], providers: [provideRouter(routes)] });
    TestBed.inject(DemoSettingsService).setFastMode(true);
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    const rec = TestBed.inject(ActionRecorderService);
    rec.start();
    rec.clear();
    await TestBed.inject(Router).navigateByUrl('/legal-holds/new');
    // Host page controls, outside the SnapReport panel.
    const mk = <T extends HTMLElement>(tag: string, html: string): T => {
      const el = document.createElement(tag) as T;
      el.innerHTML = html;
      document.body.appendChild(el);
      nodes.push(el);
      return el;
    };
    const newBtn = mk('button', '+ New');
    const label = mk('label', 'Matter <select id="matter"><option>Acme v. Globex</option></select>');
    const next = mk('button', 'Next');
    newBtn.click();
    label.querySelector('select')!.dispatchEvent(new Event('change', { bubbles: true }));
    next.click();
    next.click();
    const typed = mk<HTMLInputElement>('input', '');
    typed.value = 'secret-typed-text';
    typed.dispatchEvent(new Event('change', { bubbles: true }));
    TestBed.inject(MockReportService).resetDemo();
    bot = TestBed.inject(AiAssistantService);
    bot.start();
    bot.send(NO_MATCH);
    await bot.idle();
    bot.send('Yes, create a ticket');
    await bot.idle();
  });

  afterEach(() => {
    nodes.forEach((n) => n.remove());
    nodes = [];
  });

  const finish = async (): Promise<string> => {
    bot.send('No error message');
    await bot.idle();
    return bot.draft()?.description ?? '';
  };

  it('lists the steps in order after Share', async () => {
    const p = await lastValueFrom(TestBed.inject(MockReportService).captureDiagnostics({ screenshot: false, har: false, actions: true }));
    bot.completeDiagnostics(p.bundle ?? [], [], true);
    await bot.idle();
    const d = await finish();
    expect(d).toContain('Recent actions (steps to reproduce):');
    const lines = d.split('\n').filter((l) => /^\d+\. /.test(l));
    const text = lines.join('|');
    expect(text.indexOf('Opened Legal Holds / New')).toBeLessThan(text.indexOf('+ New'));
    expect(text.indexOf('+ New')).toBeLessThan(text.indexOf('Matter: Acme v. Globex'));
    expect(text.indexOf('Matter: Acme v. Globex')).toBeLessThan(text.indexOf('"Next"'));
    expect(d).not.toContain('secret-typed-text');
  });

  it('keeps the steps on Skip when the option stays on', async () => {
    bot.completeDiagnostics([], [], true);
    await bot.idle();
    const d = await finish();
    expect(d).toContain('Recent actions (steps to reproduce):');
    expect(d).toContain('Clicked "+ New"');
    expect(d).toContain('Clicked "Next"');
  });

  it('omits the section when the option is off', async () => {
    bot.completeDiagnostics([], [], false);
    await bot.idle();
    expect(await finish()).not.toContain('Recent actions');
  });
});
