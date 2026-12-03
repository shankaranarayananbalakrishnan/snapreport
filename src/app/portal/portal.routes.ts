import { inject } from '@angular/core';
import { Routes } from '@angular/router';
import { AuthSessionService } from '../services/auth-session.service';
import { authGuard } from '../guards/auth.guard';
import { roleGuard } from '../guards/role.guard';
import { EXTERRO_ROLES, NOTIFICATION_VIEW_ROLES } from '../models/auth.model';
import { KbApprovalsQueueComponent } from './kb-approvals-queue/kb-approvals-queue.component';
import { KbArticlesComponent } from './kb-articles/kb-articles.component';
import { KbDraftReviewComponent } from './kb-draft-review/kb-draft-review.component';
import { NotificationsComponent } from './notifications/notifications.component';
import { PortalDashboardComponent } from './portal-dashboard/portal-dashboard.component';
import { PortalLoginComponent } from './portal-login/portal-login.component';
import { PortalShellComponent } from './portal-shell/portal-shell.component';
import { PortalTicketDetailComponent } from './portal-ticket-detail/portal-ticket-detail.component';
import { TicketTableComponent } from './ticket-table/ticket-table.component';

/** Routes for the external ticket portal, mounted at `/portal`. */
export const PORTAL_ROUTES: Routes = [
  {
    path: '',
    component: PortalShellComponent,
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: () => (inject(AuthSessionService).currentUser() ? 'dashboard' : 'login'),
      },
      { path: 'login', component: PortalLoginComponent },
      {
        path: 'dashboard',
        component: PortalDashboardComponent,
        canActivate: [authGuard, roleGuard(EXTERRO_ROLES)],
      },
      { path: 'tickets', component: TicketTableComponent, canActivate: [authGuard] },
      { path: 'tickets/:id', component: PortalTicketDetailComponent, canActivate: [authGuard] },
      {
        path: 'notifications',
        component: NotificationsComponent,
        canActivate: [authGuard, roleGuard(NOTIFICATION_VIEW_ROLES)],
      },
      { path: 'kb', pathMatch: 'full', redirectTo: 'kb/articles' },
      {
        path: 'kb/approvals',
        component: KbApprovalsQueueComponent,
        canActivate: [authGuard, roleGuard(EXTERRO_ROLES)],
      },
      {
        // The draft review component reads the case id from the `id` param.
        path: 'kb/drafts/:id',
        component: KbDraftReviewComponent,
        canActivate: [authGuard, roleGuard(EXTERRO_ROLES)],
      },
      {
        path: 'kb/articles',
        component: KbArticlesComponent,
        canActivate: [authGuard, roleGuard(EXTERRO_ROLES)],
      },
      { path: '**', redirectTo: 'login' },
    ],
  },
];

