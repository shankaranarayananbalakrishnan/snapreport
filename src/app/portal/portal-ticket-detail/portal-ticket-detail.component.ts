import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
  viewChildren,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { timer } from 'rxjs';
import { PortalUser } from '../../models/auth.model';
import { SEED_USERS } from '../../data/mock-users';
import { ResolutionInput, StageExtras, StaffTicketView, TicketView } from '../../models/ticket-portal.model';
import { AiPriority, DEV_TEAM_IDS, ROOT_CAUSE_CATEGORIES, RootCauseCategory, TEAMS, TICKET_STAGES, TeamId, TicketStage, teamName } from '../../models/ticket.model';
import { AuthSessionService } from '../../services/auth-session.service';
import { KbCurationService } from '../../services/kb-curation.service';
import { TicketLifecycleService, validateResolution } from '../../services/ticket-lifecycle.service';
import { PortalActionResult, TicketPortalService } from '../../services/ticket-portal.service';
import { ToastService } from '../../services/toast.service';
import { AttachmentCardComponent } from '../../shared/attachment-card.component';
import { CommentTimelineComponent } from '../../shared/comment-timeline.component';
import { EmptyStateComponent } from '../../shared/empty-state.component';
import { IconComponent } from '../../shared/icon.component';
import { StatusChipComponent } from '../../shared/status-chip.component';
import { PORTAL_ROLE_CHANGED_EVENT } from '../portal-shell/portal-shell.component';

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), a[href], select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const PRIORITIES: AiPriority[] = ['P1', 'P2', 'P3', 'P4'];

type DialogKind = 'resolve';

function isStaffView(view: TicketView): view is StaffTicketView {
  return 'internalNotes' in view;
}

function toLocalInput(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

@Component({
  selector: 'sr-portal-ticket-detail',
  standalone: true,
  imports: [DatePipe, RouterLink, AttachmentCardComponent, CommentTimelineComponent, EmptyStateComponent, IconComponent, StatusChipComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!user()) {
      <sr-empty-state icon="user" title="Sign in required" message="Sign in to view this ticket.">
        <a class="btn primary" routerLink="/portal/login">Go to sign in</a>
      </sr-empty-state>
    } @else if (!ticket()) {
      <sr-empty-state icon="alert" title="We couldn't find that ticket.">
        <a class="btn primary" routerLink="/portal/tickets">Back to tickets</a>
      </sr-empty-state>
    } @else {
      @let t = ticket()!;
      <a class="back" routerLink="/portal/tickets"><sr-icon name="arrowLeft" /> All tickets</a>

      <header class="head">
        <div>
          <p class="id sr-muted">{{ t.id }}</p>
          <h1>{{ t.title }}</h1>
        </div>
        <div class="chips">
          <sr-status-chip [value]="t.status" />
          @if (t.displayStatus === 'New') {
            <span class="new">New</span>
          }
          @if (t.aiRisk; as r) {
            <span [class]="'badge ' + r.priority" [attr.title]="'Severity: ' + r.severity">{{ r.priority }}</span>
          }
        </div>
      </header>

      <div class="layout">
        <div class="main">
          @if (t.aiRisk; as r) {
            <section class="card" aria-labelledby="ai-h">
              <h2 id="ai-h">AI risk analysis</h2>
              <div class="score" role="img" [attr.aria-label]="'Risk score ' + r.score + ' out of 100'">
                <div class="bar"><div class="fill" [class]="'fill ' + r.priority" [style.width.%]="r.score"></div></div>
                <strong>{{ r.score }}/100</strong>
              </div>
              <dl class="meta">
                <div><dt>Severity</dt><dd>{{ r.severity }}</dd></div>
                <div><dt>Priority</dt><dd>{{ r.priority }}</dd></div>
                <div><dt>Suggested team</dt><dd>{{ teamLabel(r.suggestedTeam) }}</dd></div>
              </dl>
              @if (r.factors.length > 0) {
                <ul class="factors" aria-label="Risk factors">
                  @for (f of r.factors; track f.label) {
                    <li><strong>{{ f.weight > 0 ? '+' : '' }}{{ f.weight }}</strong> {{ f.label }} <span class="sr-muted">{{ f.detail }}</span></li>
                  }
                </ul>
              }
              <p class="pre">{{ r.rationale }}</p>
              @if (r.overriddenBy; as o) {
                <p class="override-note">Priority overridden by {{ o.name }} on {{ o.at | date: 'medium' }}: {{ o.reason }}</p>
              }
            </section>
          }

          <section class="card" aria-labelledby="desc-h">
            <h2 id="desc-h">Description</h2>
            <p class="pre">{{ t.description }}</p>
            <dl class="meta">
              <div>
                <dt>Submitted</dt>
                <dd>{{ t.submittedAt | date: 'medium' }} by {{ t.submittedBy.name }}</dd>
              </div>
              <div>
                <dt>Assignee</dt>
                <dd>{{ assigneeLabel(t) }}</dd>
              </div>
              <div>
                <dt>Team</dt>
                <dd>{{ teamLabel(t.team) }}</dd>
              </div>
              @if (staff(); as s) {
                <div>
                  <dt>Organisation</dt>
                  <dd>{{ s.organisationName }}</dd>
                </div>
              }
            </dl>
          </section>

          @if (t.conversation; as conv) {
            <section class="card" aria-labelledby="conv-h">
              <h2 id="conv-h">Chat transcript summary</h2>
              <p class="pre">{{ conv.summary }}</p>
              <details>
                <summary>Full transcript ({{ conv.messages.length }} messages)</summary>
                <ul class="comments">
                  @for (m of conv.messages; track $index) {
                    <li class="comment"><strong>{{ m.from === 'bot' ? 'Assistant' : 'Client' }}:</strong> {{ m.text }}</li>
                  }
                </ul>
              </details>
            </section>
          }

          <section class="card" aria-labelledby="att-h">
            <h2 id="att-h">Attachments</h2>
            @if (t.attachments.length === 0) {
              <p class="sr-muted">No attachments.</p>
            } @else {
              @if (t.attachments.length > 1) {
                <button type="button" class="btn" (click)="downloadAll()">
                  <sr-icon name="download" [size]="14" />
                  <span>Download all</span>
                </button>
              }
              <div class="stack">
                @for (a of t.attachments; track a.id) {
                  <sr-attachment-card [attachment]="a" />
                }
              </div>
            }
          </section>

          <section class="card" aria-labelledby="cmt-h">
            <h2 id="cmt-h">Conversation</h2>
            <sr-comment-timeline [comments]="t.comments" [history]="t.statusHistory" [staffMode]="true" />
            <div class="reply-head">
              <label class="field" for="reply-input">Reply to client (visible to the client)</label>
              <button type="button" class="btn" aria-label="Add reply" [attr.aria-expanded]="replyOpen()" (click)="replyOpen.set(!replyOpen())">
                <sr-icon name="plus" [size]="14" />
              </button>
            </div>
            @if (replyOpen()) {
              <textarea
                id="reply-input"
                rows="3"
                maxlength="2000"
                [value]="replyText()"
                (input)="replyText.set($any($event.target).value)"
              ></textarea>
              @if (replyError()) {
                <p class="error" role="alert">{{ replyError() }}</p>
              }
              <button type="button" class="btn" (click)="sendReply()">Send reply</button>
            }
          </section>

          @if (staff(); as s) {
            <section class="card internal" aria-labelledby="notes-h">
              <h2 id="notes-h">Internal notes <span class="tag">Exterro only</span></h2>
              @if (s.internalNotes.length === 0) {
                <p class="sr-muted">No internal notes.</p>
              } @else {
                <ul class="comments">
                  @for (n of s.internalNotes; track n.id) {
                    <li class="comment">
                      <div class="c-head">
                        <strong>{{ n.authorName }}</strong>
                        <span class="sr-muted">{{ n.at | date: 'medium' }}</span>
                      </div>
                      <p class="pre">{{ n.body }}</p>
                    </li>
                  }
                </ul>
              }
              <label class="field" for="note-input">Add internal note</label>
              <textarea
                id="note-input"
                rows="3"
                [value]="noteText()"
                (input)="noteText.set($any($event.target).value)"
              ></textarea>
              @if (noteError()) {
                <p class="error" role="alert">{{ noteError() }}</p>
              }
              <button type="button" class="btn" (click)="addNote()">Add note</button>
            </section>
          }
        </div>

        <aside class="side" aria-label="Actions">
          <section class="card" aria-labelledby="act-h">
            <h2 id="act-h">Actions</h2>

            @if (canSetPriority()) {
              <label class="field" for="prio">Override priority</label>
              <select id="prio" [value]="overridePriority()" (change)="overridePriority.set($any($event.target).value)">
                @for (p of priorities; track p) {
                  <option [value]="p" [selected]="p === overridePriority()">{{ p }}</option>
                }
              </select>
              <label class="field" for="prio-reason">Reason (required)</label>
              <textarea id="prio-reason" rows="2" [value]="overrideReason()" (input)="overrideReason.set($any($event.target).value)"></textarea>
              <button type="button" class="btn" (click)="applyOverride()">Override priority</button>

              <label class="field" for="team">Assign team</label>
              <select id="team" [value]="teamChoice()" (change)="onTeamChange($any($event.target).value)">
                <option value="">Choose a team</option>
                @for (tm of teams; track tm.id) {
                  <option [value]="tm.id" [selected]="tm.id === teamChoice()">{{ tm.name }}</option>
                }
              </select>
              <button type="button" class="btn" (click)="applyTeam()">Assign team</button>
            }

            @if (canAssign()) {
              <label class="field" for="dev">{{ t.assigneeName ? 'Reassign assignee' : 'Assignee' }}</label>
              <select id="dev" [value]="developerId()" (change)="developerId.set($any($event.target).value)">
                <option value="" [selected]="developerId() === ''">Unassigned</option>
                @for (d of teamMembers(); track d.id) {
                  <option [value]="d.id" [selected]="d.id === developerId()">{{ d.name }}</option>
                }
              </select>
              <button type="button" class="btn" (click)="assign()">
                {{ t.assigneeName ? 'Reassign' : 'Assign' }}
              </button>
            }

            @if (canSetEta()) {
              <div class="eta-row">
                <label class="field" for="eta-at">ETA</label>
                <div class="eta-ctl">
                  <input id="eta-at" type="datetime-local" [value]="etaInput()" (input)="etaInput.set($any($event.target).value)" />
                  <span class="eta-quick">
                    <button type="button" class="btn" (click)="quickEta(4)">+4h</button>
                    <button type="button" class="btn" (click)="quickEta(24)">+1 day</button>
                    <button type="button" class="btn" (click)="quickEta(72)">+3 days</button>
                  </span>
                  <input id="eta-reason" type="text" maxlength="500" placeholder="Reason (optional)" aria-label="ETA reason" [value]="etaReason()" (input)="etaReason.set($any($event.target).value)" />
                  <button type="button" class="btn primary" (click)="applyEta()">Set ETA</button>
                </div>
                @if (t.etaAt) {
                  <span class="sr-muted">Current: {{ t.etaAt | date: 'medium' }} ({{ t.etaSource === 'manual' ? 'set manually' : 'SLA' }})</span>
                }
                @if (etaError()) {
                  <p class="error" role="alert">{{ etaError() }}</p>
                }
              </div>
            }

            @if (canChangeStage()) {
              <label class="field" for="stage">Status</label>
              <select id="stage" [value]="stageChoice()" (change)="onStageChange($any($event.target).value)">
                @for (s of stages; track s.id) {
                  <option [value]="s.id" [selected]="s.id === stageChoice()">{{ s.label }}</option>
                }
              </select>
              @if (needsDevTeam()) {
                <label class="field" for="stage-team">Dev team</label>
                <select id="stage-team" [value]="stageTeam()" (change)="onStageTeamChange($any($event.target).value)">
                  <option value="">Choose a dev team</option>
                  @for (tm of devTeams; track tm.id) {
                    <option [value]="tm.id" [selected]="tm.id === stageTeam()">{{ tm.name }}</option>
                  }
                </select>
              }
              @if (stageNeedsAssignee()) {
                <label class="field" for="stage-assignee">{{ stageChoice() === 'dev-in-progress' || stageChoice() === 'qa-in-progress' ? 'Assignee (required)' : 'Assignee' }}</label>
                <select id="stage-assignee" [value]="stageAssignee()" (change)="stageAssignee.set($any($event.target).value)">
                  <option value="" [selected]="stageAssignee() === ''">Unassigned</option>
                  @for (m of stageMembers(); track m.id) {
                    <option [value]="m.id" [selected]="m.id === stageAssignee()">{{ m.name }}</option>
                  }
                </select>
              }
              <button type="button" class="btn primary" (click)="updateStage($event)">Update</button>
            }
            @if (!hasActions()) {
              <p class="sr-muted">No actions available for you on this ticket right now.</p>
            }

            @if (actionError()) {
              <p class="error" role="alert">{{ actionError() }}</p>
            }
          </section>

          @if (staff(); as s) {
            @if (s.resolution; as r) {
              <section class="card" aria-labelledby="resn-h">
                <h2 id="resn-h">Resolution</h2>
                <dl class="meta res">
                  <div><dt>Root cause (RCA)</dt><dd class="pre">{{ r.rca }}</dd></div>
                  <div><dt>Category</dt><dd>{{ r.rootCauseCategory }}</dd></div>
                  <div><dt>Fix</dt><dd class="pre">{{ r.fix }}</dd></div>
                  <div>
                    <dt>Files / components changed</dt>
                    <dd>
                      @if (r.filesChanged.length === 0) {
                        None listed
                      } @else {
                        <ul class="files">
                          @for (f of r.filesChanged; track $index) {
                            <li><code>{{ f }}</code></li>
                          }
                        </ul>
                      }
                    </dd>
                  </div>
                  <div><dt>Fix version</dt><dd>{{ r.fixVersion || 'Not set' }}</dd></div>
                  @if (r.prLink) {
                    <div><dt>PR / commit</dt><dd><a [href]="r.prLink" target="_blank" rel="noopener noreferrer">{{ r.prLink }}</a></dd></div>
                  }
                  @if (r.preventive) {
                    <div><dt>Preventive actions</dt><dd class="pre">{{ r.preventive }}</dd></div>
                  }
                  <div><dt>Resolved by</dt><dd>{{ r.resolvedBy.name }} on {{ r.resolvedAt | date: 'medium' }}</dd></div>
                </dl>
              </section>
            }
            @if (s.status === 'Resolved') {
              <section class="card" aria-labelledby="kb-h">
                <h2 id="kb-h"><sr-icon name="book" /> Knowledge base</h2>
                @if (kbCase(); as c) {
                  <p>KB case {{ c.id }}: <strong>{{ kbStateLabel() }}</strong></p>
                <ul class="plain" aria-label="Approver status">
                  @for (a of kbApprovers(); track a.role) {
                    <li>{{ a.label }} ({{ a.name }}): {{ a.status }}</li>
                  }
                </ul>
                @if (kbWaitingNote(); as note) {
                  <p class="sr-muted" role="status">{{ note }}</p>
                }
                @if (kbCanDecide()) {
                  <div class="row">
                    <button type="button" class="btn primary" (click)="kbApprove()">Approve</button>
                    <button type="button" class="btn" (click)="kbRejecting.set(true)">Reject</button>
                  </div>
                  @if (kbRejecting()) {
                    <label for="kb-rej-reason">Reason (required)</label>
                    <textarea id="kb-rej-reason" rows="3" [value]="kbReason()" (input)="kbReason.set($any($event.target).value)"></textarea>
                    <div class="row">
                      <button type="button" class="btn" (click)="kbRejecting.set(false)">Cancel</button>
                      <button type="button" class="btn primary" (click)="kbReject()">Reject</button>
                    </div>
                  }
                }
                  <a class="btn" [routerLink]="['/portal/kb/drafts', c.id]">Open KB case {{ c.id }}</a>
                } @else if (canDraftKb()) {
                  <p class="sr-muted">No KB entry has been drafted from this ticket.</p>
                  <button type="button" class="btn primary" (click)="draftKb()">Draft KB entry</button>
                } @else {
                  <p class="sr-muted">No KB entry yet. Support roles can draft one.</p>
                }
                @if (kbError()) {
                  <p class="error" role="alert">{{ kbError() }}</p>
                }
              </section>
            }
          }
        </aside>
      </div>

      @if (dialog(); as kind) {
        <div class="backdrop" (click)="onBackdropClick($event)">
          <div
            #dialogEl
            class="dialog"
            role="dialog"
            aria-modal="true"
            tabindex="-1"
            aria-labelledby="dlg-title"
            (keydown)="onDialogKeydown($event)"
          >
            <h2 id="dlg-title">Resolve ticket</h2>
            <label class="field" for="res-rca">Root cause (RCA) (required, 20 to 2000 characters)</label>
            <textarea id="res-rca" rows="3" maxlength="2000" [value]="rca()" (input)="rca.set($any($event.target).value)"></textarea>
            @if (errors()['rca']) {
              <p class="error" role="alert">{{ errors()['rca'] }}</p>
            }
            <label class="field" for="res-cat">Category of root cause (required)</label>
            <select id="res-cat" [value]="rootCategory()" (change)="rootCategory.set($any($event.target).value)">
              <option value="" [selected]="rootCategory() === ''">Choose a category</option>
              @for (c of rootCategories; track c) {
                <option [value]="c" [selected]="c === rootCategory()">{{ c }}</option>
              }
            </select>
            @if (errors()['rootCauseCategory']) {
              <p class="error" role="alert">{{ errors()['rootCauseCategory'] }}</p>
            }
            <label class="field" for="res-fix">Fix description (required, 20 to 2000 characters)</label>
            <textarea id="res-fix" rows="3" maxlength="2000" [value]="fixText()" (input)="fixText.set($any($event.target).value)"></textarea>
            @if (errors()['fix']) {
              <p class="error" role="alert">{{ errors()['fix'] }}</p>
            }
            <span class="field" id="res-files-l">Files / components changed</span>
            @for (f of files(); track $index) {
              <div class="row">
                <input type="text" class="grow" [attr.aria-label]="'File path ' + ($index + 1)" placeholder="src/path/to/file.ts" [value]="f" (input)="setFile($index, $any($event.target).value)" />
                <button type="button" class="btn" [attr.aria-label]="'Remove file ' + ($index + 1)" (click)="removeFile($index)">Remove</button>
              </div>
            }
            <div class="row"><button type="button" class="btn" (click)="addFile()">Add file</button></div>
            @if (errors()['filesChanged']) {
              <p class="error" role="alert">{{ errors()['filesChanged'] }}</p>
            }
            <label class="field" for="res-ver">Fix version or release</label>
            <input id="res-ver" type="text" placeholder="4.2.1" [value]="fixVersion()" (input)="fixVersion.set($any($event.target).value)" />
            <label class="field" for="res-pr">PR / commit link (optional)</label>
            <input id="res-pr" type="url" placeholder="https://" [value]="prLink()" (input)="prLink.set($any($event.target).value)" />
            @if (errors()['prLink']) {
              <p class="error" role="alert">{{ errors()['prLink'] }}</p>
            }
            <label class="field" for="res-prev">Preventive actions (optional)</label>
            <textarea id="res-prev" rows="2" [value]="preventive()" (input)="preventive.set($any($event.target).value)"></textarea>
            <label class="check">
              <input type="checkbox" [checked]="notifyClient()" (change)="notifyClient.set($any($event.target).checked)" />
              Notify client and request confirmation
            </label>
            @if (dialogError()) {
              <p class="error" role="alert">{{ dialogError() }}</p>
            }
            <div class="row end">
              <button type="button" class="btn" (click)="closeDialog()">Cancel</button>
              <button type="button" class="btn primary" (click)="submitDialog()">Resolve ticket</button>
            </div>
          </div>
        </div>
      }
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .back {
      display: inline-flex;
      align-items: center;
      gap: var(--sr-space-2);
      margin-bottom: var(--sr-space-3);
      color: var(--sr-text-secondary);
      text-decoration: none;
      font-size: 14px;
    }
    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--sr-space-3);
      margin-bottom: var(--sr-space-4);
    }
    .head h1 {
      margin: 0;
      font-size: 22px;
    }
    .id {
      margin: 0 0 2px;
      font-size: 13px;
    }
    .chips {
      display: flex;
      align-items: center;
      gap: var(--sr-space-2);
    }
    .new {
      padding: 2px 10px;
      border-radius: 999px;
      background: var(--sr-primary);
      color: #fff;
      font-size: 12px;
      font-weight: 600;
    }
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 320px;
      gap: var(--sr-space-4);
      align-items: start;
    }
    .main,
    .side,
    .stack {
      display: flex;
      flex-direction: column;
      gap: var(--sr-space-4);
    }
    .stack {
      gap: var(--sr-space-2);
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: var(--sr-space-2);
      padding: var(--sr-space-4);
      background: var(--sr-surface);
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-card);
    }
    .badge {
      padding: 2px 10px;
      border-radius: 6px;
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      background: #64748b;
    }
    .badge.P1 { background: #dc2626; }
    .badge.P2 { background: #ea580c; }
    .badge.P3 { background: #b45309; }
    .score {
      display: flex;
      align-items: center;
      gap: var(--sr-space-3);
    }
    .bar {
      flex: 1;
      height: 10px;
      border-radius: 999px;
      background: var(--sr-border);
      overflow: hidden;
    }
    .fill {
      height: 100%;
      background: #64748b;
    }
    .fill.P1 { background: #dc2626; }
    .fill.P2 { background: #ea580c; }
    .fill.P3 { background: #b45309; }
    .factors {
      margin: 0;
      padding-left: 18px;
      font-size: 14px;
    }
    .override-note {
      margin: 0;
      font-size: 13px;
      color: var(--sr-text-secondary);
    }
    .card.internal {
      border-style: dashed;
    }
    h2 {
      display: flex;
      align-items: center;
      gap: var(--sr-space-2);
      margin: 0;
      font-size: 16px;
    }
    .pre {
      margin: 0;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .meta {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: var(--sr-space-3);
      margin: var(--sr-space-2) 0 0;
      font-size: 13px;
    }
    .meta dt {
      color: var(--sr-text-secondary);
    }
    .meta dd {
      margin: 0;
    }
    .reply-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sr-space-2);
      margin-top: var(--sr-space-3);
    }
    .timeline,
    .comments {
      display: flex;
      flex-direction: column;
      gap: var(--sr-space-2);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .timeline li {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sr-space-3);
      font-size: 14px;
    }
    .comment {
      padding: var(--sr-space-3);
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-control);
      background: var(--sr-bg);
    }
    .comment.fix {
      border-color: var(--sr-success);
    }
    .comment.fix-rejection {
      border-color: var(--sr-danger);
    }
    .c-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--sr-space-2);
      margin-bottom: var(--sr-space-1);
      font-size: 13px;
    }
    .tag {
      padding: 1px 8px;
      border: 1px solid var(--sr-border);
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      color: var(--sr-text-secondary);
    }
    .tag.fix {
      color: var(--sr-success);
    }
    .tag.rej {
      color: var(--sr-danger);
    }
    .field {
      margin-top: var(--sr-space-2);
      font-size: 13px;
      font-weight: 600;
    }
    textarea,
    select {
      width: 100%;
      padding: 8px 10px;
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-control);
      background: var(--sr-surface);
      color: var(--sr-text);
      font: inherit;
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sr-space-2);
    }
    .row.end {
      justify-content: flex-end;
      margin-top: var(--sr-space-3);
    }
    .error {
      margin: 0;
      color: var(--sr-danger);
      font-size: 13px;
    }
    .btn {
      display: inline-block;
      padding: 8px 16px;
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-control);
      background: var(--sr-surface);
      color: var(--sr-text);
      font-weight: 600;
      text-decoration: none;
      text-align: center;
      cursor: pointer;
    }
    .btn:hover {
      background: var(--sr-bg);
    }
    .btn.primary {
      border-color: var(--sr-primary);
      background: var(--sr-primary);
      color: #fff;
    }
    .btn.primary:hover {
      background: var(--sr-primary-dark);
    }
    .backdrop {
      position: fixed;
      inset: 0;
      z-index: 1000;
      display: grid;
      place-items: center;
      padding: var(--sr-space-4);
      background: rgba(15, 23, 42, 0.55);
    }
    .dialog {
      width: 100%;
      max-width: 480px;
      padding: var(--sr-space-5);
      display: flex;
      flex-direction: column;
      gap: var(--sr-space-2);
      background: var(--sr-surface);
      color: var(--sr-text);
      border-radius: var(--sr-radius-card);
      box-shadow: 0 20px 50px rgba(15, 23, 42, 0.35);
    }
    .dialog {
      max-height: 90vh;
      overflow-y: auto;
    }
    .dialog input[type='text'],
    .dialog input[type='url'] {
      width: 100%;
      padding: 8px 10px;
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-control);
      background: var(--sr-surface);
      color: var(--sr-text);
      font: inherit;
    }
    .grow {
      flex: 1;
    }
    .check {
      display: flex;
      align-items: center;
      gap: var(--sr-space-2);
      margin-top: var(--sr-space-2);
      font-size: 14px;
    }
    .files {
      margin: 0;
      padding-left: 18px;
    }
    code {
      font-family: ui-monospace, Consolas, monospace;
      font-size: 12px;
      background: var(--sr-bg);
      padding: 1px 4px;
      border-radius: 4px;
    }
    .res {
      grid-template-columns: 1fr;
    }
    .eta-ctl {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
      margin-bottom: 4px;
    }
    .eta-quick {
      display: inline-flex;
      gap: 4px;
    }
    @media (max-width: 899px) {
      .layout {
        grid-template-columns: 1fr;
      }
    }
    @media (max-width: 719px) {
      .backdrop {
        align-items: end;
        padding: 0;
      }
      .dialog {
        max-width: none;
        border-radius: var(--sr-radius-card) var(--sr-radius-card) 0 0;
      }
    }
  `,
})
export class PortalTicketDetailComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthSessionService);
  private readonly portal = inject(TicketPortalService);
  private readonly lifecycle = inject(TicketLifecycleService);
  private readonly curation = inject(KbCurationService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly dialogEl = viewChild<ElementRef<HTMLElement>>('dialogEl');
  private readonly attachmentCards = viewChildren(AttachmentCardComponent);

  /** Triggers each attachment download one after another. */
  protected async downloadAll(): Promise<void> {
    for (const card of this.attachmentCards()) {
      await card.download();
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  private readonly params = toSignal(this.route.paramMap);
  private previouslyFocused: HTMLElement | null = null;

  protected readonly priorities = PRIORITIES;
  protected readonly teams = TEAMS;
  protected readonly overridePriority = signal<AiPriority>('P3');
  protected readonly overrideReason = signal('');
  protected readonly teamChoice = signal('');
  protected readonly etaInput = signal('');
  protected readonly etaReason = signal('');
  protected readonly etaError = signal<string | null>(null);
  /** Members of the team picked in the Assign team select. */
  protected readonly teamMembers = computed(() => this.portal.membersOf((this.teamChoice() || null) as TeamId | null));

  protected readonly user = this.auth.currentUser;
  protected readonly ticketId = computed(() => this.params()?.get('id') ?? '');

  /** Null for unknown and out-of-scope ids alike. Clients only ever receive a ClientTicketView. */
  protected readonly ticket = computed<StaffTicketView | null>(() => {
    const u = this.user();
    const view = u ? this.portal.getTicketFor(u, this.ticketId()) : undefined;
    return view && isStaffView(view) ? view : null;
  });
  protected readonly staff = computed(() => {
    const t = this.ticket();
    return t && isStaffView(t) ? t : null;
  });
  protected readonly kbCase = computed(() => {
    const t = this.ticket();
    return t && isStaffView(t) ? this.curation.caseForTicket(t.id) : undefined;
  });

  protected readonly canSetPriority = computed(() => {
    const role = this.user()?.role;
    return role === 'support' || role === 'supportLead' || role === 'engineeringLead';
  });
  protected readonly canSetEta = computed(() => {
    const u = this.user();
    const t = this.ticket();
    if (!u || !t) {
      return false;
    }
    return (
      u.role === 'support' ||
      u.role === 'supportLead' ||
      u.role === 'engineeringLead' ||
      (u.role === 'developer' && t.assigneeId === u.id)
    );
  });
  protected readonly canAssign = computed(() => {
    const role = this.user()?.role;
    const status = this.ticket()?.status;
    return (role === 'support' || role === 'supportLead') && (status === 'Open' || status === 'In Progress');
  });
  protected readonly stages = TICKET_STAGES;
  protected readonly devTeams = TEAMS.filter((t) => DEV_TEAM_IDS.includes(t.id));
  protected readonly stageChoice = signal<TicketStage>('new');
  protected readonly stageTeam = signal('');
  protected readonly stageAssignee = signal('');
  protected readonly canChangeStage = computed(() => {
    const u = this.user();
    const t = this.ticket();
    if (!u || !t) {
      return false;
    }
    return (
      u.role === 'support' ||
      u.role === 'supportLead' ||
      u.role === 'engineeringLead' ||
      (u.role === 'developer' && t.assigneeId === u.id)
    );
  });
  private isDevStage(s: TicketStage): boolean {
    return s === 'assigned-dev' || s === 'dev-in-progress';
  }
  private isQaStage(s: TicketStage): boolean {
    return s === 'assigned-qa' || s === 'qa-in-progress';
  }
  protected readonly needsDevTeam = computed(() => {
    const team = this.ticket()?.team;
    return this.isDevStage(this.stageChoice()) && !(team && DEV_TEAM_IDS.includes(team));
  });
  protected readonly stageNeedsAssignee = computed(
    () => this.isDevStage(this.stageChoice()) || this.isQaStage(this.stageChoice()),
  );
  protected readonly stageMembers = computed(() => {
    const s = this.stageChoice();
    if (this.isQaStage(s)) {
      return this.portal.membersOf('qa');
    }
    if (this.isDevStage(s)) {
      const team = (this.needsDevTeam() ? this.stageTeam() : this.ticket()?.team) as TeamId | '' | null | undefined;
      return this.portal.membersOf(team || null);
    }
    return [];
  });
  protected readonly rootCategories = ROOT_CAUSE_CATEGORIES;
  protected readonly rca = signal('');
  protected readonly rootCategory = signal('');
  protected readonly fixText = signal('');
  protected readonly files = signal<string[]>(['']);
  protected readonly fixVersion = signal('');
  protected readonly prLink = signal('');
  protected readonly preventive = signal('');
  protected readonly notifyClient = signal(false);
  protected readonly errors = signal<Record<string, string>>({});
  private kbCurrent() {
    const revs = this.kbCase()?.revisions ?? [];
    return revs.length > 0 ? revs[revs.length - 1] : undefined;
  }
  protected readonly kbStateLabel = computed(() => {
    switch (this.kbCase()?.state) {
      case 'drafting':
        return 'Drafting';
      case 'pending-approval':
        return 'Pending approval';
      case 'rejected':
        return 'Rejected, redrafting';
      case 'published':
        return 'Published';
      default:
        return '';
    }
  });
  protected readonly kbApprovers = computed(() => {
    const decisions = this.kbCurrent()?.decisions ?? [];
    return (['supportLead', 'engineeringLead'] as const).map((role) => {
      const d = decisions.find((x) => x.role === role);
      return {
        role,
        label: role === 'supportLead' ? 'Support Lead' : 'Engineering Lead',
        name: SEED_USERS.find((u) => u.role === role)?.name ?? '',
        status: d ? (d.decision === 'approve' ? 'Approved' : 'Rejected') : 'Pending',
      };
    });
  });
  protected readonly kbCanDecide = computed(() => {
    const role = this.user()?.role;
    return (
      this.kbCase()?.state === 'pending-approval' &&
      (role === 'supportLead' || role === 'engineeringLead') &&
      !this.kbCurrent()?.decisions.some((d) => d.role === role)
    );
  });
  /** Shown to non-lead staff on a pending case. */
  protected readonly kbWaitingNote = computed(() => {
    const role = this.user()?.role;
    if (this.kbCase()?.state !== 'pending-approval' || role === 'supportLead' || role === 'engineeringLead') {
      return null;
    }
    const pending = this.kbApprovers().filter((a) => a.status === 'Pending');
    const names = (list: typeof pending) => list.map((a) => a.label + ' (' + a.name + ')').join(' and ');
    return 'Waiting for approval from ' + (pending.length ? names(pending) : 'the approvers');
  });
  protected readonly kbRejecting = signal(false);
  protected readonly kbReason = signal('');

  protected readonly canDraftKb = computed(() => {
    const role = this.user()?.role;
    return role === 'support' || role === 'supportLead';
  });
  protected readonly hasActions = computed(
    () =>
      this.canSetPriority() ||
      this.canAssign() ||
      this.canChangeStage(),
  );

  protected readonly developerId = signal('');
  protected readonly noteText = signal('');
  protected readonly noteError = signal<string | null>(null);
  protected readonly replyOpen = signal(false);
  protected readonly replyText = signal('');
  protected readonly replyError = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly kbError = signal<string | null>(null);
  protected readonly dialog = signal<DialogKind | null>(null);
  protected readonly dialogText = signal('');
  protected readonly dialogError = signal<string | null>(null);

  constructor() {
    // Reset transient form state when navigating to another ticket.
    effect(() => {
      this.ticketId();
      untracked(() => {
        this.overrideReason.set('');
        this.overridePriority.set(this.ticket()?.aiRisk?.priority ?? 'P3');
        this.teamChoice.set(this.ticket()?.team ?? '');
        this.developerId.set(this.ticket()?.assigneeId ?? '');
        this.etaInput.set(toLocalInput(this.ticket()?.etaAt ? new Date(this.ticket()!.etaAt!) : new Date()));
        this.etaReason.set('');
        this.etaError.set(null);
        this.noteText.set('');
        this.noteError.set(null);
        this.replyText.set('');
        this.replyError.set(null);
        this.replyOpen.set(false);
        this.actionError.set(null);
        this.kbError.set(null);
        this.closeDialog(false);
      });
    });

    effect(() => {
      const s = this.ticket()?.stage ?? 'new';
      untracked(() => {
        this.stageChoice.set(s);
        this.stageTeam.set('');
        this.stageAssignee.set('');
      });
    });

    const onRoleChanged = (): void => this.closeDialog(false);
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && this.dialog()) {
        event.preventDefault();
        this.closeDialog();
      }
    };
    document.addEventListener(PORTAL_ROLE_CHANGED_EVENT, onRoleChanged);
    document.addEventListener('keydown', onKey);
    this.destroyRef.onDestroy(() => {
      document.removeEventListener(PORTAL_ROLE_CHANGED_EVENT, onRoleChanged);
      document.removeEventListener('keydown', onKey);
    });
  }

  protected teamLabel(id: TeamId | null | undefined): string {
    return teamName(id);
  }

  protected onStageChange(value: string): void {
    this.stageChoice.set(value as TicketStage);
    const t = this.ticket();
    const current = this.stageMembers().some((m) => m.id === (t?.assigneeId ?? ''));
    this.stageAssignee.set(current ? (t?.assigneeId ?? '') : '');
    this.actionError.set(null);
  }

  protected onStageTeamChange(value: string): void {
    this.stageTeam.set(value);
    this.stageAssignee.set('');
  }

  protected updateStage(event?: Event): void {
    const u = this.user();
    const stage = this.stageChoice();
    if (!u) {
      return;
    }
    if (stage === 'resolved') {
      this.openDialog('resolve', event);
      return;
    }
    const extras: StageExtras = {};
    if (this.needsDevTeam()) {
      extras.team = (this.stageTeam() || null) as TeamId | null;
    }
    if (this.stageNeedsAssignee()) {
      extras.assigneeId = this.stageAssignee() || null;
    }
    const ok = this.report(this.lifecycle.setStage(u, this.ticketId(), stage, extras), 'Status updated.');
    if (!ok) {
      return;
    }
  }

  protected applyOverride(): void {
    const u = this.user();
    if (!u) {
      return;
    }
    const overwrite =
      this.ticket()?.etaSource === 'manual' &&
      typeof confirm === 'function' &&
      confirm('This ticket has a manually set ETA. Replace it with the SLA ETA for the new priority?');
    const ok = this.report(
      this.portal.overrideAiPriority(u, this.ticketId(), this.overridePriority(), this.overrideReason(), overwrite),
      `Priority overridden to ${this.overridePriority()}.`,
    );
    if (ok) {
      this.overrideReason.set('');
    }
  }

  protected applyTeam(): void {
    const u = this.user();
    const team = this.teamChoice();
    if (!u) {
      return;
    }
    if (!team) {
      this.actionError.set('Choose a team.');
      return;
    }
    this.report(this.portal.assignTeam(u, this.ticketId(), team as TeamId), 'Team assigned.');
  }

  protected onTeamChange(value: string): void {
    this.teamChoice.set(value);
    // Changing the team clears an assignee who is not in the new team.
    if (!this.portal.membersOf((value || null) as TeamId | null).some((m) => m.id === this.developerId())) {
      this.developerId.set('');
    }
  }

  protected assigneeLabel(t: StaffTicketView): string {
    const person = t.assigneeName ?? 'Unassigned';
    return t.team ? ` \u00b7 ${person}` : person;
  }

  protected quickEta(hours: number): void {
    this.etaInput.set(toLocalInput(new Date(Date.now() + hours * 3600000)));
  }

  protected applyEta(): void {
    const u = this.user();
    if (!u) {
      return;
    }
    const ms = Date.parse(this.etaInput());
    const result = this.portal.setEta(u, this.ticketId(), Number.isFinite(ms) ? new Date(ms).toISOString() : '', this.etaReason());
    if (result.ok) {
      this.etaError.set(null);
      this.etaReason.set('');
      this.toast.show('ETA updated.', { kind: 'success' });
    } else {
      this.etaError.set(result.error);
    }
  }

  protected assign(): void {
    const u = this.user();
    if (!u) {
      return;
    }
    const team = this.teamChoice();
    if (!team) {
      this.actionError.set('Choose a team first.');
      return;
    }
    this.report(
      this.portal.assignTeamAndAssignee(u, this.ticketId(), team as TeamId, this.developerId() || null),
      this.developerId() ? 'Assigned.' : 'Team saved; assignee cleared.',
    );
  }

  protected sendReply(): void {
    const u = this.user();
    if (!u) {
      return;
    }
    const result = this.lifecycle.addStaffReply(u, this.ticketId(), this.replyText());
    if (result.ok) {
      this.replyText.set('');
      this.replyError.set(null);
      this.replyOpen.set(false);
      this.toast.show('Reply sent to the client.', { kind: 'success' });
    } else {
      this.replyError.set(result.error);
    }
  }

  protected addNote(): void {
    const u = this.user();
    if (!u) {
      return;
    }
    const result = this.portal.addInternalNote(u, this.ticketId(), this.noteText());
    if (result.ok) {
      this.noteText.set('');
      this.noteError.set(null);
      this.toast.show('Internal note added.', { kind: 'success' });
    } else {
      this.noteError.set(result.error);
    }
  }

  protected kbApprove(): void {
    const u = this.user();
    const c = this.kbCase();
    if (!u || !c) {
      return;
    }
    const result = this.curation.decide(u, c.id, 'approve');
    if (result.ok) {
      this.kbError.set(null);
      this.toast.show(result.case.state === 'published' ? 'Approved. The article is published.' : 'Approved.', {
        kind: 'success',
      });
    } else {
      this.kbError.set(result.error);
    }
  }

  protected kbReject(): void {
    const u = this.user();
    const c = this.kbCase();
    if (!u || !c) {
      return;
    }
    const result = this.curation.decide(u, c.id, 'reject', this.kbReason());
    if (result.ok) {
      this.kbError.set(null);
      this.kbRejecting.set(false);
      this.kbReason.set('');
      this.toast.show('Rejected. The agent is redrafting with your reason.', { kind: 'success' });
    } else {
      this.kbError.set(result.error);
    }
  }

  protected draftKb(): void {
    const u = this.user();
    if (!u) {
      return;
    }
    const result = this.curation.startManually(u, this.ticketId());
    if (result.ok) {
      this.kbError.set(null);
      this.toast.show('KB draft started.', { kind: 'success' });
    } else {
      this.kbError.set(result.error);
    }
  }

  protected openDialog(kind: DialogKind, event?: Event): void {
    this.previouslyFocused = (event?.currentTarget as HTMLElement | null) ?? (document.activeElement as HTMLElement | null);
    this.actionError.set(null);
    this.resetResolveForm();
    this.dialog.set(kind);
    const sub = timer(0).subscribe(() => {
      const root = this.dialogEl()?.nativeElement;
      (root?.querySelector<HTMLElement>(FOCUSABLE) ?? root)?.focus();
    });
    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }

  protected closeDialog(restoreFocus = true): void {
    if (this.dialog() === null) {
      return;
    }
    this.dialog.set(null);
    this.resetResolveForm();
    this.stageChoice.set(this.ticket()?.stage ?? 'new');
    if (restoreFocus && this.previouslyFocused?.isConnected) {
      this.previouslyFocused.focus();
    }
    this.previouslyFocused = null;
  }

  protected submitDialog(): void {
    const u = this.user();
    const kind = this.dialog();
    if (!u || !kind) {
      return;
    }
    const input: ResolutionInput = {
      rca: this.rca(),
      rootCauseCategory: this.rootCategory() as RootCauseCategory,
      fix: this.fixText(),
      filesChanged: this.files(),
      fixVersion: this.fixVersion(),
      prLink: this.prLink(),
      preventive: this.preventive(),
      notifyClient: this.notifyClient(),
    };
    const errs = validateResolution(input);
    this.errors.set(errs);
    if (Object.keys(errs).length > 0) {
      this.dialogError.set(null);
      return;
    }
    const result = this.lifecycle.setStage(u, this.ticketId(), 'resolved', { resolution: input });
    if (result.ok) {
      this.closeDialog();
      this.toast.show(
        input.notifyClient ? 'Resolution saved. Waiting for the customer to confirm.' : 'Ticket resolved.',
        { kind: 'success' },
      );
    } else {
      this.dialogError.set(result.error);
    }
  }

  protected setFile(index: number, value: string): void {
    this.files.update((l) => l.map((f, i) => (i === index ? value : f)));
  }

  protected addFile(): void {
    this.files.update((l) => [...l, '']);
  }

  protected removeFile(index: number): void {
    this.files.update((l) => (l.length > 1 ? l.filter((_, i) => i !== index) : ['']));
  }

  private resetResolveForm(): void {
    this.rca.set('');
    this.rootCategory.set('');
    this.fixText.set('');
    this.files.set(['']);
    this.fixVersion.set('');
    this.prLink.set('');
    this.preventive.set('');
    this.notifyClient.set(false);
    this.errors.set({});
    this.dialogError.set(null);
  }

  protected onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeDialog();
    }
  }

  /** Keeps Tab focus inside the dialog. */
  protected onDialogKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') {
      return;
    }
    const root = this.dialogEl()?.nativeElement;
    if (!root) {
      return;
    }
    const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) {
      event.preventDefault();
      root.focus();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !root.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !root.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  }

  /** Shows a toast on success or the inline error on failure. Returns whether the action succeeded. */
  private report(result: PortalActionResult, successMessage: string): boolean {
    if (result.ok) {
      this.actionError.set(null);
      this.toast.show(successMessage, { kind: 'success' });
      return true;
    }
    this.actionError.set(result.error);
    return false;
  }
}

