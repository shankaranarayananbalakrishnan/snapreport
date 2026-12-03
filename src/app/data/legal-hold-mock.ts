import { FollowUpTemplate, HoldDraft, IssuingOfficer, MockCustodian, MockMatter, QuestionnaireOption } from '../models/legal-hold.model';

export const MOCK_MATTERS: MockMatter[] = [
  { id: 'M-201', name: 'KTC v. Harlow Industries' },
  { id: 'M-202', name: 'Brandt Employment Claim' },
  { id: 'M-203', name: 'Falcon Antitrust Inquiry' },
  { id: 'M-204', name: 'Vendor Dispute Q4' },
  { id: 'M-205', name: 'Patent 8,412 Infringement' },
  { id: 'M-206', name: 'Incident 2026-014' },
  { id: 'M-207', name: 'Ortega v. Delmar Foods' },
  { id: 'M-208', name: 'Atlas-Orion Merger' },
];

export const TEMPLATES = ['Legal Hold Template', 'Employment Matter Template', 'Regulatory Inquiry Template'];

export const DATA_SOURCES = ['Email', 'File Shares', 'SharePoint', 'Slack', 'Microsoft Teams', 'Mobile Devices', 'Laptops'];

export const ISSUING_OFFICERS: IssuingOfficer[] = [
  { name: 'Dana Whitfield', title: 'General Counsel', email: 'dana.whitfield@exterro.com' },
  { name: 'Marcus Chen', title: 'Senior Litigation Counsel', email: 'marcus.chen@exterro.com' },
  { name: 'Priya Natarajan', title: 'Director of Legal Operations', email: 'priya.natarajan@exterro.com' },
  { name: 'Elliot Brandt', title: 'Associate General Counsel', email: 'elliot.brandt@exterro.com' },
];

export const QUESTIONNAIRES: QuestionnaireOption[] = [
  { id: 'Q-1', name: 'Custodian Data Sources Questionnaire' },
  { id: 'Q-2', name: 'Device and Account Inventory' },
  { id: 'Q-3', name: 'Records Retention Check' },
];

export const FOLLOW_UP_TABS = ['Reissue', 'FYI Reminder', 'Resend', 'Escalation', 'Release'] as const;

export const NOTICE_SUBJECT = 'Legal Hold Notice: Action required';
export const NOTICE_BODY = `Dear Custodian,

You are receiving this notice because you may have information relevant to a legal matter. Please preserve all documents, emails, messages and other data that relate to this matter, and do not delete or alter them.

Review and Acknowledge this Hold: [Review and Acknowledge this Notice]

If you have questions about this hold, select Ask Question(s) and a member of the legal team will respond.

Thank you,
Legal Department`;
export const ACK_LINK_TEXT = 'Review and Acknowledge this Notice';

function followUp(subject: string, body: string): FollowUpTemplate {
  return { appendEmail: true, highPriority: false, subject, body };
}

export function emptyDraft(matter: string, template: string): HoldDraft {
  return {
    matter,
    template,
    name: '',
    description: '',
    serviceNow: false,
    noAcknowledgement: false,
    dataSources: [],
    keywords: '',
    effectiveFrom: '',
    effectiveTo: '',
    indefinite: false,
    ongoing: false,
    custodians: [],
    noticeSubject: NOTICE_SUBJECT,
    noticeBody: NOTICE_BODY,
    officerName: '',
    officerTitle: '',
    officerEmail: '',
    interviewType: 'Questionnaire',
    questionnaires: [],
    followUps: {
      Reissue: followUp('Reissue: Legal Hold Notice', 'This hold has been updated. Please review the revised notice.'),
      'FYI Reminder': followUp('Reminder: Legal Hold in effect', 'This is a reminder that the legal hold remains in effect.'),
      Resend: followUp('Resend: Legal Hold Notice', 'We are resending the legal hold notice for your review.'),
      Escalation: followUp('Escalation: Acknowledgement overdue', 'We have not received your acknowledgement. Please respond today.'),
      Release: followUp('Release: Legal Hold lifted', 'The legal hold has been released. You no longer need to preserve this data.'),
    },
    notes: '',
  };
}

const FIRST = ['Alice', 'Brian', 'Carla', 'Devon', 'Elena', 'Farid', 'Grace', 'Hector', 'Irene', 'Jamal', 'Keiko', 'Liam', 'Maya', 'Noah', 'Olivia'];
const LAST = ['Anders', 'Bishop', 'Castillo', 'Dunn', 'Ellis', 'Fischer'];
const TITLES = ['Paralegal', 'Sales Manager', 'Software Engineer', 'Accountant', 'HR Business Partner', 'Product Manager'];
const DEPTS = ['Legal', 'Sales', 'Engineering', 'Finance', 'Human Resources', 'Product'];
const STATUSES: MockCustodian['employmentStatus'][] = ['Active', 'Active', 'Active', 'Terminated', 'On Leave'];

export const MOCK_CUSTODIANS: MockCustodian[] = Array.from({ length: 30 }, (_, i) => ({
  id: `C-${1000 + i}`,
  name: `${FIRST[i % FIRST.length]} ${LAST[Math.floor(i / FIRST.length) * 3 + (i % 3)]}`,
  employmentStatus: STATUSES[i % STATUSES.length],
  jobTitle: TITLES[i % TITLES.length],
  guid: `3f2a${(1000 + i).toString(16)}-7c1d-4e8b-9a0f-${(900000 + i * 37).toString(16).padStart(12, '0')}`,
  department: DEPTS[i % DEPTS.length],
  activeHolds: i % 4,
  createdBy: 'Exterro Admin',
  lastUpdated: `2026-02-${String((i % 27) + 1).padStart(2, '0')}`,
}));
