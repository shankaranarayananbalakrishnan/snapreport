import { Injectable, computed, inject } from '@angular/core';
import { EXTERRO_ROLES, PortalUser, Role } from '../models/auth.model';
import {
  ClientTicketView,
  InternalNote,
  StaffTicketView,
  TicketComment,
  TicketFilters,
  TicketView,
} from '../models/ticket-portal.model';
import { AiPriority, TeamId, TEAMS, Ticket, TicketPriority, clientTeamLabel, stageOf, teamName } from '../models/ticket.model';
import { ETA_HOURS, severityForPriority } from './risk-analysis.service';
import { SEED_ORGANISATIONS } from '../data/mock-users';
import { AuthSessionService } from './auth-session.service';
import { MockReportService, TICKET_YEAR } from './mock-report.service';

export type PortalActionResult = { ok: true } | { ok: false; error: string };

const PRIORITY_ROLES: readonly Role[] = ['support', 'supportLead', 'engineeringLead'];
const PRIORITIES: readonly TicketPriority[] = ['Low', 'Medium', 'High', 'Critical'];

export const EMPTY_TICKET_FILTERS: TicketFilters = {
  clientId: null,
  status: null,
  assigneeId: null,
  priority: null,
  aiPriority: null,
  team: null,
  stage: null,
};

const AI_PRIORITIES: readonly AiPriority[] = ['P1', 'P2', 'P3', 'P4'];
const HOUR_MS = 60 * 60 * 1000;

function rank(t: Ticket): number {
  const p = t.aiRisk?.priority;
  return p ? AI_PRIORITIES.indexOf(p) : AI_PRIORITIES.length;
}

function isExterro(user: PortalUser): boolean {
  return EXTERRO_ROLES.includes(user.role);
}

/** Organisation scoping and field projection for ticket reads, plus Exterro-only edits. */
@Injectable({ providedIn: 'root' })
export class TicketPortalService {
  private readonly reports = inject(MockReportService);
  private readonly auth = inject(AuthSessionService);
  private noteCount = 0;

  /** Shared source for the My reports list and the tab badge. */
  readonly clientTickets = computed(
    () => this.listFor(this.auth.currentClient(), EMPTY_TICKET_FILTERS) as ClientTicketView[],
  );

  /** Tickets visible to the user, projected for their role and filtered. Client and priority filters apply to Exterro users only. */
  listFor(user: PortalUser, filters: TicketFilters): TicketView[] {
    const staff = isExterro(user);
    return this.reports
      .tickets()
      .filter((t) => this.inScope(user, t))
      .filter((t) => !filters.status || t.status === filters.status)
      .filter((t) => !filters.assigneeId || t.assigneeId === filters.assigneeId)
      .filter((t) => !staff || !filters.clientId || t.organisationId === filters.clientId)
      .filter((t) => !staff || !filters.priority || t.priority === filters.priority)
      .filter((t) => !staff || !filters.aiPriority || t.aiRisk?.priority === filters.aiPriority)
      .filter((t) => !staff || !filters.team || t.team === filters.team)
      .filter((t) => !staff || !filters.stage || stageOf(t) === filters.stage)
      .sort((a, b) => (staff ? this.compare(a, b) : 0))
      .map((t) => this.project(user, t));
  }

  /** Returns undefined for unknown and out-of-scope ids alike. */
  getTicketFor(user: PortalUser, id: string): TicketView | undefined {
    const ticket = this.reports.getTicket(id);
    return ticket && this.inScope(user, ticket) ? this.project(user, ticket) : undefined;
  }

  setPriority(user: PortalUser, id: string, priority: TicketPriority): PortalActionResult {
    if (!PRIORITY_ROLES.includes(user.role)) {
      return { ok: false, error: 'Your role cannot change ticket priority.' };
    }
    if (!PRIORITIES.includes(priority)) {
      return { ok: false, error: 'Unknown priority.' };
    }
    const ticket = this.reports.getTicket(id);
    if (!ticket || !this.inScope(user, ticket)) {
      return { ok: false, error: 'Ticket not found.' };
    }
    this.reports.updateTicket(id, { priority });
    return { ok: true };
  }

  /** Default staff order: newest first by submitted date. Ties fall back to AI priority, then score. */
  private compare(a: Ticket, b: Ticket): number {
    return (
      Date.parse(b.submittedAt) - Date.parse(a.submittedAt) ||
      rank(a) - rank(b) ||
      (b.aiRisk?.score ?? 0) - (a.aiRisk?.score ?? 0)
    );
  }

  /** Overrides the AI priority. Support and leads only; a reason is required. */
  overrideAiPriority(
    user: PortalUser,
    id: string,
    priority: AiPriority,
    reason: string,
    overwriteManualEta = false,
  ): PortalActionResult {
    if (!PRIORITY_ROLES.includes(user.role)) {
      return { ok: false, error: 'Your role cannot override ticket priority.' };
    }
    if (!AI_PRIORITIES.includes(priority)) {
      return { ok: false, error: 'Unknown priority.' };
    }
    const text = reason?.trim() ?? '';
    if (text === '') {
      return { ok: false, error: 'A reason is required to override the priority.' };
    }
    const ticket = this.reports.getTicket(id);
    if (!ticket || !ticket.aiRisk || !this.inScope(user, ticket)) {
      return { ok: false, error: 'Ticket not found.' };
    }
    const etaHours = ETA_HOURS[priority];
    this.reports.updateTicket(id, {
      aiRisk: {
        ...ticket.aiRisk,
        priority,
        severity: severityForPriority(priority),
        overriddenBy: { userId: user.id, name: user.name, reason: text, at: new Date().toISOString() },
      },
      // A manual ETA survives a priority change unless the user confirmed the overwrite.
      ...(ticket.etaSource === 'manual' && !overwriteManualEta
        ? {}
        : {
            etaHours,
            etaAt: new Date(Date.parse(ticket.aiRisk.analysedAt) + etaHours * HOUR_MS).toISOString(),
            etaSource: 'sla' as const,
          }),
    });
    return { ok: true };
  }

  /** Assigns the owning team. Support and leads only. */
  assignTeam(user: PortalUser, id: string, team: TeamId): PortalActionResult {
    if (!PRIORITY_ROLES.includes(user.role)) {
      return { ok: false, error: 'Your role cannot assign teams.' };
    }
    if (!TEAMS.some((t) => t.id === team)) {
      return { ok: false, error: 'Choose a team.' };
    }
    const ticket = this.reports.getTicket(id);
    if (!ticket || !this.inScope(user, ticket)) {
      return { ok: false, error: 'Ticket not found.' };
    }
    if (ticket.team === team) {
      return { ok: true };
    }
    const keep = this.membersOf(team).some((u) => u.id === ticket.assigneeId);
    this.reports.updateTicket(id, {
      team,
      assigneeId: keep ? ticket.assigneeId : null,
      comments: [
        ...ticket.comments,
        this.systemComment(user, `Assigned to ${teamName(team)}`, new Date().toISOString()),
      ],
    });
    return { ok: true };
  }

  /** Team members who can be assigned: developer-role users on the team. */
  membersOf(team: TeamId | null | undefined): PortalUser[] {
    return this.auth.users.filter((u) => u.role === 'developer' && !!team && !!u.teamIds?.includes(team));
  }

  /**
   * Saves the team and the assignee together. Support and leads only.
   * An assignee who is not in the chosen team is rejected.
   */
  assignTeamAndAssignee(
    user: PortalUser,
    id: string,
    team: TeamId,
    assigneeId: string | null,
    skipRoleCheck = false,
  ): PortalActionResult {
    if (!skipRoleCheck && user.role !== 'support' && user.role !== 'supportLead') {
      return { ok: false, error: 'Your role cannot assign tickets.' };
    }
    if (!TEAMS.some((t) => t.id === team)) {
      return { ok: false, error: 'Choose a team.' };
    }
    const ticket = this.reports.getTicket(id);
    if (!ticket || !this.inScope(user, ticket)) {
      return { ok: false, error: 'Ticket not found.' };
    }
    const person = assigneeId ? this.auth.users.find((u) => u.id === assigneeId) : undefined;
    if (assigneeId && (!person || person.role !== 'developer' || !person.teamIds?.includes(team))) {
      return { ok: false, error: 'Choose an assignee from the selected team.' };
    }
    if (assigneeId && ticket.status !== 'Open' && ticket.status !== 'In Progress') {
      return { ok: false, error: 'Only Open or In Progress tickets can be assigned.' };
    }
    const nextAssignee = assigneeId ?? null;
    if (ticket.team === team && ticket.assigneeId === nextAssignee) {
      return { ok: true };
    }
    const now = new Date().toISOString();
    const patch: Partial<Ticket> = { team, assigneeId: nextAssignee };
    if (nextAssignee && ticket.status === 'Open') {
      patch.status = 'In Progress';
      patch.statusHistory = [...ticket.statusHistory, { status: 'In Progress', at: now }];
    }
    // Clients see the team only; the person is recorded in an internal note.
    patch.comments = [...ticket.comments, this.systemComment(user, `Assigned to ${teamName(team)}`, now)];
    patch.internalNotes = [
      ...ticket.internalNotes,
      this.internalNote(user, `Assigned to ${teamName(team)}${person ? ' \u2014 ' + person.name : ''}`, now),
    ];
    this.reports.updateTicket(id, patch);
    return { ok: true };
  }

  /** Sets the ETA manually. Support, leads and the assigned developer only. */
  setEta(user: PortalUser, id: string, etaIso: string, reason = ''): PortalActionResult {
    const ticket = this.reports.getTicket(id);
    if (!ticket || !this.inScope(user, ticket)) {
      return { ok: false, error: 'Ticket not found.' };
    }
    const allowed =
      PRIORITY_ROLES.includes(user.role) || (user.role === 'developer' && ticket.assigneeId === user.id);
    if (!allowed) {
      return { ok: false, error: 'Your role cannot set the ETA.' };
    }
    const ms = Date.parse(etaIso);
    if (!etaIso || !Number.isFinite(ms)) {
      return { ok: false, error: 'Choose a valid ETA date and time.' };
    }
    const why = reason?.trim() ?? '';
    if (why.length > 500) {
      return { ok: false, error: 'The reason can be at most 500 characters.' };
    }
    const now = new Date().toISOString();
    const eta = new Date(ms).toISOString();
    const role = user.role === 'developer' || user.role === 'engineeringLead' ? 'Developer' : 'Exterro Support';
    this.reports.updateTicket(id, {
      etaAt: eta,
      etaSource: 'manual',
      etaSetBy: { userId: user.id, name: user.name, role },
      etaSetAt: now,
      etaReason: why || undefined,
      comments: [
        ...ticket.comments,
        this.systemComment(user, `ETA updated to ${new Date(eta).toUTCString()} by ${role}`, now),
      ],
    });
    return { ok: true };
  }

  private systemComment(author: PortalUser, body: string, at: string): TicketComment {
    this.noteCount += 1;
    return {
      id: `CMT-${TICKET_YEAR}-${Date.now().toString(36)}-s${this.noteCount}`,
      authorId: author.id,
      authorName: author.name,
      authorRole: author.role,
      at,
      kind: 'system',
      body,
    };
  }

  private internalNote(author: PortalUser, body: string, at: string): InternalNote {
    this.noteCount += 1;
    return {
      id: `NOTE-${TICKET_YEAR}-${Date.now().toString(36)}-${this.noteCount}`,
      authorId: author.id,
      authorName: author.name,
      at,
      body,
    };
  }

  addInternalNote(user: PortalUser, id: string, body: string): PortalActionResult {
    if (!isExterro(user)) {
      return { ok: false, error: 'Your role cannot add internal notes.' };
    }
    const text = body?.trim() ?? '';
    if (text.length === 0) {
      return { ok: false, error: 'A note cannot be blank.' };
    }
    const ticket = this.reports.getTicket(id);
    if (!ticket || !this.inScope(user, ticket)) {
      return { ok: false, error: 'Ticket not found.' };
    }
    this.noteCount += 1;
    const note: InternalNote = {
      id: `NOTE-${TICKET_YEAR}-${Date.now().toString(36)}-${this.noteCount}`,
      authorId: user.id,
      authorName: user.name,
      at: new Date().toISOString(),
      body: text,
    };
    this.reports.updateTicket(id, { internalNotes: [...ticket.internalNotes, note] });
    return { ok: true };
  }

  private inScope(user: PortalUser, ticket: Ticket): boolean {
    return isExterro(user) || ticket.organisationId === user.organisationId;
  }

  private nameOf(userId: string | null): string | null {
    if (!userId) {
      return null;
    }
    return this.auth.users.find((u) => u.id === userId)?.name ?? null;
  }

  private displayStatus(t: Ticket): string {
    return t.status === 'Open' && !t.assigneeId ? 'New' : t.status;
  }

  private project(user: PortalUser, t: Ticket): TicketView {
    return isExterro(user) ? this.toStaff(t) : this.toClient(t);
  }

  private toStaff(t: Ticket): StaffTicketView {
    return {
      ...structuredClone(t),
      organisationName: SEED_ORGANISATIONS.find((o) => o.id === t.organisationId)?.name ?? t.organisationId,
      assigneeName: this.nameOf(t.assigneeId),
      displayStatus: this.displayStatus(t),
      stage: stageOf(t),
    };
  }

  /** Explicit whitelist. Never spread the ticket, so new internal fields cannot leak. */
  private toClient(t: Ticket): ClientTicketView {
    return {
      id: t.id,
      title: t.title,
      description: t.description,
      category: t.category,
      status: t.status,
      displayStatus: this.displayStatus(t),
      submittedAt: t.submittedAt,
      submittedBy: { name: t.submittedBy.name, email: t.submittedBy.email },
      teamName: clientTeamLabel(t.team),
      etaAt: t.etaAt ?? null,
      etaSource: t.etaSource ?? 'sla',
      attachments: structuredClone(t.attachments),
      comments: structuredClone(t.comments),
      statusHistory: structuredClone(t.statusHistory),
      suggestedArticleIds: [...t.suggestedArticleIds],
      ...(t.resolution
        ? {
            resolution: {
              fix: t.resolution.fix,
              fixVersion: t.resolution.fixVersion,
              resolvedAt: t.resolution.resolvedAt,
            },
          }
        : {}),
    };
  }
}
