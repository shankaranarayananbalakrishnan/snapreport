import { Injectable, inject, signal } from '@angular/core';
import { EXTERRO_ROLES, PortalUser } from '../models/auth.model';
import { LifecycleAction, ResolutionInput, StageExtras, TicketComment } from '../models/ticket-portal.model';
import {
  DEV_TEAM_IDS,
  ROOT_CAUSE_CATEGORIES,
  RootCauseCategory,
  TICKET_STAGES,
  TeamId,
  Ticket,
  TicketResolution,
  TicketStage,
  TicketStatus,
  clientTeamLabel,
  stageLabel,
  stageOf,
  stageToStatus,
} from '../models/ticket.model';
import { AuthSessionService } from './auth-session.service';
import { KbCurationService } from './kb-curation.service';
import { DiagnosticAttachment } from '../models/report.model';
import { MockReportService, TICKET_YEAR } from './mock-report.service';
import { NotificationService } from './notification.service';
import { PortalActionResult, TicketPortalService } from './ticket-portal.service';

export const AUTO_CLOSE_DAYS = 7;
export const COMMENT_MAX = 2000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const RESOLUTION_TEXT_MIN = 20;
export const RESOLUTION_TEXT_MAX = 2000;
const FILES_REQUIRED_FOR: readonly RootCauseCategory[] = ['Code defect', 'Configuration'];

function teamLabelFor(user: PortalUser): string {
  return user.role === 'developer' || user.role === 'engineeringLead' ? 'Engineering' : 'Exterro Support';
}

/** Support, leads and the assigned developer can resolve a ticket that is not yet Resolved. */
export function canResolveTicket(user: PortalUser, ticket: Pick<Ticket, 'status' | 'assigneeId'>): boolean {
  if (ticket.status === 'Resolved') {
    return false;
  }
  return (
    user.role === 'support' ||
    user.role === 'supportLead' ||
    user.role === 'engineeringLead' ||
    (user.role === 'developer' && ticket.assigneeId === user.id)
  );
}

/** Field errors keyed by field name; empty when the report is valid. */
export function validateResolution(input: ResolutionInput): Record<string, string> {
  const errors: Record<string, string> = {};
  const range = (value: string | undefined, label: string, key: string): void => {
    const len = value?.trim().length ?? 0;
    if (len === 0) {
      errors[key] = `${label} is required.`;
    } else if (len < RESOLUTION_TEXT_MIN || len > RESOLUTION_TEXT_MAX) {
      errors[key] = `${label} must be ${RESOLUTION_TEXT_MIN} to ${RESOLUTION_TEXT_MAX} characters.`;
    }
  };
  range(input.rca, 'Root cause (RCA)', 'rca');
  if (!ROOT_CAUSE_CATEGORIES.includes(input.rootCauseCategory)) {
    errors['rootCauseCategory'] = 'Choose a root cause category.';
  }
  range(input.fix, 'Fix description', 'fix');
  const files = (input.filesChanged ?? []).map((f) => f.trim()).filter((f) => f !== '');
  if (files.length === 0 && FILES_REQUIRED_FOR.includes(input.rootCauseCategory)) {
    errors['filesChanged'] = 'List at least one file or component changed for this category.';
  }
  const link = input.prLink?.trim() ?? '';
  if (link !== '' && !/^https?:\/\/\S+$/i.test(link)) {
    errors['prLink'] = 'Enter a valid http(s) link.';
  }
  return errors;
}

/** Applies role, status and scope checked lifecycle actions to tickets. */
@Injectable({ providedIn: 'root' })
export class TicketLifecycleService {
  private readonly reports = inject(MockReportService);
  private readonly auth = inject(AuthSessionService);
  private readonly curation = inject(KbCurationService);
  private readonly notifications = inject(NotificationService);
  private readonly portal = inject(TicketPortalService);

  private readonly _clockOffsetDays = signal(0);
  private commentCount = 0;

  /** Days the Mock_Clock is ahead of real time. */
  readonly clockOffsetDays = this._clockOffsetDays.asReadonly();

  /** Current Mock_Clock time. */
  now(): Date {
    return new Date(Date.now() + this._clockOffsetDays() * DAY_MS);
  }

  resetClock(): void {
    this._clockOffsetDays.set(0);
  }

  applyAction(user: PortalUser, ticketId: string, action: LifecycleAction): PortalActionResult {
    const ticket = this.reports.getTicket(ticketId);
    if (!ticket || !this.inScope(user, ticket)) {
      return { ok: false, error: 'Ticket not found.' };
    }
    switch (action.type) {
      case 'assign':
        return this.assign(user, ticket, action.developerId);
      case 'resolve':
        return this.resolveByStaff(user, ticket, action.input);
      case 'postFix':
        return this.postFix(user, ticket, action.body);
      case 'confirmFix':
        return this.confirmFix(user, ticket);
      case 'rejectFix':
        return this.rejectFix(user, ticket, action.reason);
      case 'autoClose':
        return this.autoClose(ticket);
      default:
        return { ok: false, error: 'Unknown action.' };
    }
  }

  /** Advances the Mock_Clock by the offset and auto-closes every eligible ticket. Returns the number closed. */
  runAutoClose(nowOffsetDays: number): number {
    if (Number.isFinite(nowOffsetDays) && nowOffsetDays > 0) {
      this._clockOffsetDays.update((d) => d + nowOffsetDays);
    }
    let closed = 0;
    for (const t of this.reports.tickets()) {
      if (this.isIdleWaiting(t) && this.autoClose(t).ok) {
        closed += 1;
      }
    }
    return closed;
  }

  /** Appends a public client comment. Does not change the status. Notifies Support only. */
  addClientComment(
    user: PortalUser,
    ticketId: string,
    body: string,
    attachments: DiagnosticAttachment[] = [],
  ): PortalActionResult {
    if (user.role !== 'client') {
      return { ok: false, error: 'Only the client can add a comment here.' };
    }
    const ticket = this.reports.getTicket(ticketId);
    if (!ticket || !this.inScope(user, ticket)) {
      return { ok: false, error: 'Ticket not found.' };
    }
    if (ticket.status === 'Resolved') {
      return { ok: false, error: 'This ticket is resolved. Report a new issue if the problem returns.' };
    }
    const text = body?.trim() ?? '';
    if (text === '') {
      return { ok: false, error: 'A comment cannot be blank.' };
    }
    if (text.length > COMMENT_MAX) {
      return { ok: false, error: `A comment can be at most ${COMMENT_MAX} characters.` };
    }
    const c = this.comment(user, 'client-comment', text, attachments);
    const updated = this.reports.updateTicket(ticket.id, { comments: [...ticket.comments, c] });
    this.notifications.notifyComment(updated ?? ticket, c.id);
    return { ok: true };
  }

  /** Public staff reply, visible to the client. Exterro roles only. */
  addStaffReply(user: PortalUser, ticketId: string, body: string): PortalActionResult {
    if (!EXTERRO_ROLES.includes(user.role)) {
      return { ok: false, error: 'Your role cannot reply to clients.' };
    }
    const ticket = this.reports.getTicket(ticketId);
    if (!ticket) {
      return { ok: false, error: 'Ticket not found.' };
    }
    const text = body?.trim() ?? '';
    if (text === '') {
      return { ok: false, error: 'A reply cannot be blank.' };
    }
    if (text.length > COMMENT_MAX) {
      return { ok: false, error: `A reply can be at most ${COMMENT_MAX} characters.` };
    }
    this.reports.updateTicket(ticket.id, {
      comments: [...ticket.comments, this.comment(user, 'staff-reply', text)],
    });
    return { ok: true };
  }

  /**
   * Moves a ticket to a workflow stage. Support, leads and the assigned developer or QA member only.
   * Reopening (leaving Resolved) is limited to support and leads.
   */
  setStage(user: PortalUser, ticketId: string, stage: TicketStage, extras: StageExtras = {}): PortalActionResult {
    const ticket = this.reports.getTicket(ticketId);
    if (!ticket || !EXTERRO_ROLES.includes(user.role)) {
      return { ok: false, error: 'Ticket not found.' };
    }
    if (!TICKET_STAGES.some((s) => s.id === stage)) {
      return { ok: false, error: 'Choose a status.' };
    }
    const lead = user.role === 'support' || user.role === 'supportLead' || user.role === 'engineeringLead';
    if (!lead && !(user.role === 'developer' && ticket.assigneeId === user.id)) {
      return { ok: false, error: 'Your role cannot change this ticket status.' };
    }
    const current = stageOf(ticket);
    if (current === 'resolved' && stage === 'resolved') {
      return { ok: false, error: 'This ticket is already resolved.' };
    }
    if (current === 'resolved' && !lead) {
      return { ok: false, error: 'Only support and leads can reopen a ticket.' };
    }

    if (stage === 'resolved') {
      if (!extras.resolution) {
        return { ok: false, error: 'A resolution report is required.' };
      }
      const result = this.resolveByStaff(user, ticket, extras.resolution);
      if (!result.ok) {
        return result;
      }
      const after = this.reports.getTicket(ticketId);
      if (after) {
        const finalStage = stageOf({ ...after, stage: after.status === 'Resolved' ? 'resolved' : 'waiting-customer' });
        this.finishStage(user, after, finalStage, {});
      }
      return { ok: true };
    }

    // Work out the team and assignee the target stage needs.
    let team: TeamId | null | undefined = ticket.team;
    let assigneeId: string | null = extras.assigneeId !== undefined ? extras.assigneeId : ticket.assigneeId;
    let change = false;
    const isDev = stage === 'assigned-dev' || stage === 'dev-in-progress';
    const isQa = stage === 'assigned-qa' || stage === 'qa-in-progress';
    if (isDev) {
      team = extras.team ?? ticket.team;
      if (!team || !DEV_TEAM_IDS.includes(team)) {
        return { ok: false, error: 'Choose a dev team for this stage.' };
      }
      change = true;
    } else if (isQa) {
      team = 'qa';
      change = true;
    }
    if (change && team) {
      const members = this.portal.membersOf(team);
      if (assigneeId && !members.some((m) => m.id === assigneeId)) {
        if (extras.assigneeId) {
          return { ok: false, error: 'Choose an assignee from the selected team.' };
        }
        assigneeId = null;
      }
      if ((stage === 'dev-in-progress' || stage === 'qa-in-progress') && !assigneeId) {
        return { ok: false, error: 'Choose an assignee for this stage.' };
      }
    }

    const reopening = current === 'resolved';
    const baseStatus = stageToStatus(stage);
    if (reopening) {
      // Put the ticket back in an assignable status first; keeps the resolution history.
      const reopened = this.reports.updateTicket(ticket.id, {
        reopenCount: ticket.reopenCount + 1,
        closure: undefined,
        ...this.transition(ticket, baseStatus),
      });
      if (!reopened) {
        return { ok: false, error: 'Ticket not found.' };
      }
    }
    if (change && team) {
      const r = this.portal.assignTeamAndAssignee(user, ticket.id, team, assigneeId, true);
      if (!r.ok) {
        return r;
      }
    }
    const fresh = this.reports.getTicket(ticket.id) ?? ticket;
    this.finishStage(user, fresh, stage, { team });
    return { ok: true };
  }

  private finishStage(user: PortalUser, ticket: Ticket, stage: TicketStage, _opts: { team?: TeamId | null }): void {
    const status = stageToStatus(stage);
    const patch: Partial<Ticket> = { stage };
    if (ticket.status !== status) {
      Object.assign(patch, this.transition(ticket, status));
    }
    const role = teamLabelFor(user);
    const team = clientTeamLabel(ticket.team);
    let friendly: string;
    switch (stage) {
      case 'assigned-qa':
      case 'qa-in-progress':
        friendly = 'Your ticket is with the QA team';
        break;
      case 'assigned-dev':
      case 'dev-in-progress':
        friendly = `Being worked on by ${team}`;
        break;
      case 'waiting-customer':
        friendly = 'We are waiting for your reply';
        break;
      case 'resolved':
        friendly = 'Your ticket has been resolved';
        break;
      default:
        friendly = 'Your ticket has been received';
    }
    patch.comments = [
      ...ticket.comments,
      this.comment(user, 'system', `Status changed to ${stageLabel(stage)} by ${role}. ${friendly}`),
    ];
    this.reports.updateTicket(ticket.id, patch);
  }

  private assign(user: PortalUser, ticket: Ticket, developerId: string): PortalActionResult {
    if (user.role !== 'support' && user.role !== 'supportLead') {
      return { ok: false, error: 'Your role cannot assign tickets.' };
    }
    if (ticket.status !== 'Open' && ticket.status !== 'In Progress') {
      return { ok: false, error: 'Only Open or In Progress tickets can be assigned.' };
    }
    const dev = this.auth.users.find((u) => u.id === developerId);
    if (!dev || dev.role !== 'developer') {
      return { ok: false, error: 'Choose a developer to assign.' };
    }
    const patch: Partial<Ticket> = { assigneeId: dev.id };
    if (ticket.status === 'Open') {
      Object.assign(patch, this.transition(ticket, 'In Progress'));
    }
    this.reports.updateTicket(ticket.id, patch);
    return { ok: true };
  }

  /**
   * The only staff path to Resolved. Saves the resolution report, then either asks the client to confirm
   * (Waiting for Customer plus a public fix comment) or resolves directly and starts KB curation.
   */
  private resolveByStaff(user: PortalUser, ticket: Ticket, input: ResolutionInput): PortalActionResult {
    if (!canResolveTicket(user, ticket)) {
      return { ok: false, error: 'Your role cannot resolve this ticket.' };
    }
    const errors = validateResolution(input);
    const first = Object.values(errors)[0];
    if (first) {
      return { ok: false, error: first };
    }
    const now = this.now().toISOString();
    const version = input.fixVersion?.trim() ?? '';
    const resolution: TicketResolution = {
      rca: input.rca.trim(),
      rootCauseCategory: input.rootCauseCategory,
      fix: input.fix.trim(),
      filesChanged: input.filesChanged.map((f) => f.trim()).filter((f) => f !== ''),
      fixVersion: version,
      ...(input.prLink?.trim() ? { prLink: input.prLink.trim() } : {}),
      ...(input.preventive?.trim() ? { preventive: input.preventive.trim() } : {}),
      resolvedBy: { userId: user.id, name: user.name },
      resolvedAt: now,
    };
    if (input.notifyClient) {
      const body = version ? `${resolution.fix}\n\nFix version: ${version}` : resolution.fix;
      this.reports.updateTicket(ticket.id, {
        resolution,
        comments: [...ticket.comments, this.comment(user, 'fix', body)],
        ...this.transition(ticket, 'Waiting for Customer'),
      });
      return { ok: true };
    }
    const updated = this.reports.updateTicket(ticket.id, {
      resolution,
      closure: { kind: 'resolved-by-staff', by: 'staff', reason: 'resolved-by-staff', at: now },
      comments: [...ticket.comments, this.comment(user, 'system', `Ticket resolved by ${teamLabelFor(user)}`)],
      ...this.transition(ticket, 'Resolved'),
    });
    if (updated) {
      this.curation.onTicketResolved(updated);
    }
    return { ok: true };
  }

  private postFix(user: PortalUser, ticket: Ticket, body: string): PortalActionResult {
    const allowed =
      (user.role === 'developer' && ticket.assigneeId === user.id) || user.role === 'engineeringLead';
    if (!allowed) {
      return { ok: false, error: 'Your role cannot post a fix on this ticket.' };
    }
    if (ticket.status !== 'In Progress') {
      return { ok: false, error: 'A fix can only be posted on an In Progress ticket.' };
    }
    const text = body?.trim() ?? '';
    if (text === '') {
      return { ok: false, error: 'A fix description is required.' };
    }
    this.reports.updateTicket(ticket.id, {
      comments: [...ticket.comments, this.comment(user, 'fix', text)],
      ...this.transition(ticket, 'Waiting for Customer'),
    });
    return { ok: true };
  }

  private confirmFix(user: PortalUser, ticket: Ticket): PortalActionResult {
    if (user.role !== 'client') {
      return { ok: false, error: 'Only the client can confirm a fix.' };
    }
    if (ticket.status !== 'Waiting for Customer') {
      return { ok: false, error: 'This ticket is not waiting for the customer.' };
    }
    this.resolve(ticket, 'confirmed');
    return { ok: true };
  }

  private rejectFix(user: PortalUser, ticket: Ticket, reason: string): PortalActionResult {
    if (user.role !== 'client') {
      return { ok: false, error: 'Only the client can reject a fix.' };
    }
    if (ticket.status !== 'Waiting for Customer') {
      return { ok: false, error: 'This ticket is not waiting for the customer.' };
    }
    const text = reason?.trim() ?? '';
    if (text === '') {
      return { ok: false, error: 'A reason is required.' };
    }
    this.reports.updateTicket(ticket.id, {
      comments: [...ticket.comments, this.comment(user, 'fix-rejection', text)],
      reopenCount: ticket.reopenCount + 1,
      ...this.transition(ticket, 'In Progress'),
    });
    return { ok: true };
  }

  private autoClose(ticket: Ticket): PortalActionResult {
    if (!this.isIdleWaiting(ticket)) {
      return { ok: false, error: 'This ticket is not eligible for auto-close.' };
    }
    this.resolve(ticket, 'auto-closed');
    return { ok: true };
  }

  private resolve(ticket: Ticket, kind: 'confirmed' | 'auto-closed'): void {
    const at = this.now().toISOString();
    const updated = this.reports.updateTicket(ticket.id, {
      closure: { kind, at },
      ...this.transition(ticket, 'Resolved'),
    });
    if (updated) {
      this.curation.onTicketResolved(updated);
    }
  }

  private isIdleWaiting(ticket: Ticket): boolean {
    if (ticket.status !== 'Waiting for Customer') {
      return false;
    }
    const last = ticket.statusHistory[ticket.statusHistory.length - 1];
    const since = Date.parse(last?.at ?? ticket.submittedAt);
    return this.now().getTime() - since >= AUTO_CLOSE_DAYS * DAY_MS;
  }

  /** Patch fields for a status change with exactly one new history entry. */
  private transition(ticket: Ticket, status: TicketStatus): Partial<Ticket> {
    return {
      status,
      statusHistory: [...ticket.statusHistory, { status, at: this.now().toISOString() }],
    };
  }

  private comment(
    author: PortalUser,
    kind: TicketComment['kind'],
    body: string,
    attachments: DiagnosticAttachment[] = [],
  ): TicketComment {
    this.commentCount += 1;
    return {
      ...(attachments.length ? { attachments } : {}),
      id: `CMT-${TICKET_YEAR}-${Date.now().toString(36)}-${this.commentCount}`,
      authorId: author.id,
      authorName: author.name,
      authorRole: author.role,
      at: this.now().toISOString(),
      kind,
      body,
    };
  }

  private inScope(user: PortalUser, ticket: Ticket): boolean {
    return EXTERRO_ROLES.includes(user.role) || ticket.organisationId === user.organisationId;
  }
}
