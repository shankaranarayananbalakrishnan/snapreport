import { TeamId } from './ticket.model';

export type Role = 'client' | 'support' | 'developer' | 'supportLead' | 'engineeringLead';

export const EXTERRO_ROLES: Role[] = ['support', 'developer', 'supportLead', 'engineeringLead'];
export const NOTIFY_ROLES: Role[] = ['support', 'supportLead'];
/** Roles that can open the Notifications tab: ticket/comment recipients plus Engineering Lead (KB approvals). */
export const NOTIFICATION_VIEW_ROLES: Role[] = ['support', 'supportLead', 'engineeringLead'];

export interface Organisation {
  id: string;
  name: string;
  kind: 'client' | 'internal';
}

export interface PortalUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  organisationId: string;
  /** Teams this staff member belongs to; used for team-based assignment. */
  teamIds?: TeamId[];
}

export interface AuthSession {
  userId: string;
  /** ISO string. */
  signedInAt: string;
  via: 'portal-login' | 'product-sso';
}

