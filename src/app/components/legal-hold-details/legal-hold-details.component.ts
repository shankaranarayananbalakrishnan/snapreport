import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ACK_LINK_TEXT, DATA_SOURCES, FOLLOW_UP_TABS, ISSUING_OFFICERS, MOCK_MATTERS, QUESTIONNAIRES, emptyDraft } from '../../data/legal-hold-mock';
import { HoldCustodian, HoldDraft, MockCustodian } from '../../models/legal-hold.model';
import { LegalHoldService } from '../../services/legal-hold.service';
import { ToastService } from '../../services/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { ModalComponent } from '../../shared/modal.component';
import { HostShellComponent } from '../host-shell/host-shell.component';
import { AddCustodiansModalComponent } from './add-custodians-modal.component';

export interface SectionDef {
  id: string;
  label: string;
}
export const SECTIONS: SectionDef[] = [
  { id: 'info', label: 'Legal Hold Information' },
  { id: 'preservation', label: 'Preservation' },
  { id: 'custodians', label: 'Custodians' },
  { id: 'notice', label: 'Notice' },
  { id: 'officer', label: 'Issuing Officer' },
  { id: 'interviews', label: 'Interviews' },
  { id: 'followup', label: 'Follow-up Notices' },
  { id: 'notes', label: 'Notes' },
];

export type HoldDialog = null | 'discard' | 'emailWarn' | 'issueConfirm';
export const DESCRIPTION_MAX = 4000;

@Component({
  selector: 'sr-legal-hold-details',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, ModalComponent, HostShellComponent, AddCustodiansModalComponent],
  templateUrl: './legal-hold-details.component.html',
  styleUrl: './legal-hold-details.component.scss',
})
export class LegalHoldDetailsComponent {
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly holds = inject(LegalHoldService);

  protected readonly sections = SECTIONS;
  protected readonly dataSources = DATA_SOURCES;
  protected readonly officers = ISSUING_OFFICERS;
  protected readonly questionnaires = QUESTIONNAIRES;
  protected readonly followTabs = FOLLOW_UP_TABS;
  protected readonly descriptionMax = DESCRIPTION_MAX;
  protected readonly ackLink = ACK_LINK_TEXT;

  readonly draft = signal<HoldDraft>(this.initialDraft());
  readonly dirty = signal(false);
  readonly activeSection = signal('info');
  readonly errors = signal<Record<string, string>>({});
  readonly sendMenuOpen = signal(false);
  readonly dialog = signal<HoldDialog>(null);
  readonly addOpen = signal(false);
  readonly showCustodianList = signal(false);
  readonly followTab = signal<string>(FOLLOW_UP_TABS[0]);
  readonly custodianQuery = signal('');
  readonly custodianChecked = signal<ReadonlySet<string>>(new Set());

  readonly filteredCustodians = computed(() => {
    const q = this.custodianQuery().trim().toLowerCase();
    return this.draft().custodians.filter((c) => !q || `${c.name} ${c.jobTitle} ${c.department}`.toLowerCase().includes(q));
  });
  readonly existingIds = computed(() => this.draft().custodians.map((c) => c.id));
  readonly follow = computed(() => this.draft().followUps[this.followTab()]);
  readonly availableQuestionnaires = computed(() => QUESTIONNAIRES.filter((q) => !this.draft().questionnaires.includes(q.id)));

  private initialDraft(): HoldDraft {
    const ctx = this.holds.context();
    return emptyDraft(ctx?.matter ?? MOCK_MATTERS[0].name, ctx?.template ?? 'Legal Hold Template');
  }

  protected questionnaireName(id: string): string {
    return QUESTIONNAIRES.find((q) => q.id === id)?.name ?? id;
  }

  patch(p: Partial<HoldDraft>): void {
    this.draft.update((d) => ({ ...d, ...p }));
    this.dirty.set(true);
    const e = { ...this.errors() };
    if ('name' in p && p.name?.trim()) delete e['name'];
    if ('officerName' in p && p.officerName) delete e['officer'];
    if ('custodians' in p && p.custodians?.length) delete e['custodians'];
    this.errors.set(e);
  }

  protected val(e: Event): string {
    return (e.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value;
  }
  protected checked(e: Event): boolean {
    return (e.target as HTMLInputElement).checked;
  }

  // ---- sections / scroll-spy
  protected goTo(id: string): void {
    this.activeSection.set(id);
    document.getElementById('sec-' + id)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }

  protected onScroll(e: Event): void {
    const box = e.target as HTMLElement;
    let current = SECTIONS[0].id;
    for (const s of SECTIONS) {
      const el = document.getElementById('sec-' + s.id);
      if (el && el.offsetTop - box.offsetTop <= box.scrollTop + 40) current = s.id;
    }
    if (current !== this.activeSection()) this.activeSection.set(current);
  }

  // ---- preservation
  protected toggleSource(s: string): void {
    const cur = this.draft().dataSources;
    this.patch({ dataSources: cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s] });
  }

  // ---- custodians
  protected onCustodiansAdded(list: MockCustodian[]): void {
    const add: HoldCustodian[] = list.map((c) => ({ ...c, holdStatus: 'Open' }));
    this.patch({ custodians: [...this.draft().custodians, ...add] });
    this.addOpen.set(false);
  }

  protected toggleChecked(id: string): void {
    this.custodianChecked.update((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  }

  protected removeChecked(): void {
    const rm = this.custodianChecked();
    this.patch({ custodians: this.draft().custodians.filter((c) => !rm.has(c.id)) });
    this.custodianChecked.set(new Set());
  }

  // ---- issuing officer
  protected onOfficer(e: Event): void {
    const name = this.val(e);
    const o = ISSUING_OFFICERS.find((x) => x.name === name);
    this.patch({ officerName: name, officerTitle: o?.title ?? '', officerEmail: o?.email ?? '' });
  }

  // ---- interviews
  protected addQuestionnaire(e: Event): void {
    const id = this.val(e);
    (e.target as HTMLSelectElement).value = '';
    if (id) this.patch({ questionnaires: [...this.draft().questionnaires, id] });
  }
  protected removeQuestionnaire(id: string): void {
    this.patch({ questionnaires: this.draft().questionnaires.filter((q) => q !== id) });
  }

  // ---- follow-ups
  protected patchFollow(p: Partial<{ appendEmail: boolean; highPriority: boolean; subject: string; body: string }>): void {
    const tab = this.followTab();
    this.patch({ followUps: { ...this.draft().followUps, [tab]: { ...this.draft().followUps[tab], ...p } } });
  }

  // ---- header actions
  toggleSend(): void {
    this.sendMenuOpen.update((v) => !v);
  }

  /** Cancel and Exit: ask first when there are unsaved changes. */
  leave(): void {
    this.sendMenuOpen.set(false);
    if (this.dirty()) {
      this.dialog.set('discard');
    } else {
      this.goListing();
    }
  }

  confirmDiscard(): void {
    this.dialog.set(null);
    this.goListing();
  }

  private goListing(): void {
    void this.router.navigateByUrl('/dashboard');
  }

  /** Save as a draft (Planned). Needs a name. */
  saveDraft(): void {
    this.sendMenuOpen.set(false);
    if (!this.draft().name.trim()) {
      this.fail({ name: 'Legal Hold Name is required.' }, 'Enter a Legal Hold Name before saving.');
      return;
    }
    this.holds.save(this.draft(), 'Planned');
    this.dirty.set(false);
    this.toast.show('Legal hold saved as draft', { kind: 'success' });
    this.goListing();
  }

  assignToMatterTeam(): void {
    this.sendMenuOpen.set(false);
    if (!this.draft().name.trim()) {
      this.fail({ name: 'Legal Hold Name is required.' }, 'Enter a Legal Hold Name first.');
      return;
    }
    this.holds.save(this.draft(), 'Planned');
    this.dirty.set(false);
    this.toast.show('Issue task assigned to Matter Team', { kind: 'success' });
    this.goListing();
  }

  /** Validates, then shows the email warning (when the notice has no acknowledgement link) or the issue confirmation. */
  issueToCustodians(): void {
    this.sendMenuOpen.set(false);
    const d = this.draft();
    const e: Record<string, string> = {};
    if (!d.name.trim()) e['name'] = 'Legal Hold Name is required.';
    if (!d.officerName) e['officer'] = 'Issuing Officer is required.';
    if (!d.custodians.length) e['custodians'] = 'Add at least 1 custodian.';
    if (Object.keys(e).length) {
      this.fail(e, 'Complete the required fields before issuing the hold.');
      return;
    }
    if (!d.noAcknowledgement && !d.noticeBody.includes(ACK_LINK_TEXT)) {
      this.dialog.set('emailWarn');
    } else {
      this.showCustodianList.set(false);
      this.dialog.set('issueConfirm');
    }
  }

  continueAfterWarning(): void {
    this.showCustodianList.set(false);
    this.dialog.set('issueConfirm');
  }

  confirmIssue(): void {
    const n = this.draft().custodians.length;
    this.holds.save(this.draft(), 'Issued');
    this.dirty.set(false);
    this.dialog.set(null);
    this.toast.show(`Legal hold issued to ${n} custodians`, { kind: 'success' });
    this.goListing();
  }

  private fail(errors: Record<string, string>, message: string): void {
    this.errors.set(errors);
    this.toast.show(message, { kind: 'error' });
    const first = errors['name'] ? 'info' : errors['custodians'] ? 'custodians' : 'officer';
    this.goTo(first);
  }
}
