import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthSessionService } from '../../services/auth-session.service';
import { MockReportService } from '../../services/mock-report.service';
import { NotificationService } from '../../services/notification.service';
import { PortalShellComponent } from './portal-shell.component';

function render(userId: string): HTMLElement {
  TestBed.inject(AuthSessionService).signIn(userId);
  const fixture = TestBed.createComponent(PortalShellComponent);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

function link(el: HTMLElement): HTMLElement | null {
  return el.querySelector('a[href="/portal/notifications"]');
}

describe('PortalShellComponent notifications link', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [PortalShellComponent], providers: [provideRouter([])] });
    const notifications = TestBed.inject(NotificationService);
    notifications.clear();
    notifications.notifySupport(TestBed.inject(MockReportService).tickets()[0]);
    notifications.notifyKbApproval('kb-1', 1, '', 'Article');
  });

  it('shows the link with an unread count for Support', () => {
    const a = link(render('u-support'));
    expect(a).not.toBeNull();
    expect(a!.textContent).toMatch(/[1-9]\d* unread/);
  });

  it.each(['u-support-lead', 'u-eng-lead'])('shows the link with an unread count for %s', (id) => {
    const a = link(render(id));
    expect(a).not.toBeNull();
    expect(a!.textContent).toMatch(/\d+ unread/);
  });

  it('shows Engineering Lead only the KB approval item in its count', () => {
    expect(link(render('u-eng-lead'))!.textContent).toContain('1 unread');
  });

  it('hides the link for Developer', () => {
    expect(link(render('u-dev'))).toBeNull();
  });
});
