export type HoldStatus = 'Active' | 'Draft' | 'Released' | 'Pending Approval' | 'Planned' | 'Issued';

export interface LegalHold {
  id: number;
  task: string;
  name: string;
  status: HoldStatus;
  matter: string;
  team: string;
  /** Five custodian counters: total, notified, acknowledged, pending, released. */
  custodian: number[];
  /** Five NCDS counters. */
  ncds: number[];
  updated: string;
  starred: boolean;
  noAcknowledgement?: boolean;
  /** Issue date (YYYY-MM-DD) or empty. */
  issuedOn?: string;
}

export interface MockMatter {
  id: string;
  name: string;
}

export interface MockCustodian {
  id: string;
  name: string;
  employmentStatus: 'Active' | 'Terminated' | 'On Leave';
  jobTitle: string;
  guid: string;
  department: string;
  activeHolds: number;
  createdBy: string;
  lastUpdated: string;
}

export interface HoldCustodian extends MockCustodian {
  /** Legal Hold Custodian status. */
  holdStatus: 'Open' | 'Issued';
}

export interface IssuingOfficer {
  name: string;
  title: string;
  email: string;
}

export interface QuestionnaireOption {
  id: string;
  name: string;
}

export interface FollowUpTemplate {
  appendEmail: boolean;
  highPriority: boolean;
  subject: string;
  body: string;
}

/** Everything the Create Legal Hold page edits. */
export interface HoldDraft {
  matter: string;
  template: string;
  name: string;
  description: string;
  serviceNow: boolean;
  noAcknowledgement: boolean;
  dataSources: string[];
  keywords: string;
  effectiveFrom: string;
  effectiveTo: string;
  indefinite: boolean;
  ongoing: boolean;
  custodians: HoldCustodian[];
  noticeSubject: string;
  noticeBody: string;
  officerName: string;
  officerTitle: string;
  officerEmail: string;
  interviewType: string;
  questionnaires: string[];
  followUps: Record<string, FollowUpTemplate>;
  notes: string;
}
