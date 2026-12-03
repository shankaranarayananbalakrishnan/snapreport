import { ApproverStamp, KnowledgeArticle } from '../models/knowledge-article.model';

/** Fixed publish date for the ten seed articles. */
export const SEED_PUBLISHED_ON = '2026-01-15T09:00:00.000Z';

/** Fresh approver stamps per article so callers can mutate one article safely. */
function seedApprovers(): ApproverStamp[] {
  return [
    { userId: 'u-support-lead', name: 'Priya Nair', role: 'supportLead', at: SEED_PUBLISHED_ON },
    { userId: 'u-eng-lead', name: 'Sathiaseelan Kuppusamy', role: 'engineeringLead', at: SEED_PUBLISHED_ON },
  ];
}

/**
 * Keyword weight overrides, keyed by normalized keyword.
 * A bare "api" scores 1, so with at most 0.5 from the KB-004 title it stays below MIN_SCORE (2).
 */
export const KEYWORD_WEIGHT_OVERRIDES: Readonly<Record<string, number>> = {
  api: 1,
};

/**
 * Words ignored when tokenizing a description.
 * "not" is deliberately excluded because keywords such as "not loading" depend on it.
 */
export const STOP_WORDS: ReadonlySet<string> = new Set([
  'the', 'a', 'an', 'is', 'are', 'am', 'was', 'were', 'be', 'been', 'i', 'me', 'my', 'we', 'our',
  'you', 'your', 'to', 'and', 'or', 'of', 'in', 'on', 'at', 'it', 'its', 'this', 'that', 'for',
  'with', 'as', 'by', 'so', 'do', 'does', 'did', 'have', 'has', 'had', 'some', 'when', 'from',
]);

export const KNOWLEDGE_BASE: readonly KnowledgeArticle[] = [
  {
    id: 'KB-001',
    title: 'Login failure from expired session',
    problem:
      'Sign-in fails or loops back to the login page because the saved session has expired or the stored credentials are stale.',
    symptoms: [
      'The login page reappears after entering valid credentials',
      'A "session expired" or "unauthorized" message is shown',
      'Sign-in worked yesterday but fails today',
    ],
    workaround: [
      'Close all browser tabs for the application.',
      'Clear cookies and site data for the application domain.',
      'Open the application in a new tab and sign in again.',
      'If the password is rejected, use "Forgot password" to reset it.',
    ],
    keywords: [
      'login',
      'log in',
      'unable to log in',
      'sign in',
      'cannot sign in',
      'session expired',
      'expired',
      'password',
      '401',
      'unauthorized',
    ],
    category: 'Authentication',
    estimatedResolutionMinutes: 5,
    status: 'approved',
    version: 'v1.0',
    approvers: seedApprovers(),
    publishedOn: SEED_PUBLISHED_ON,
  },
  {
    id: 'KB-002',
    title: 'Dashboard not loading due to browser cache',
    problem:
      'The dashboard stays blank or shows a spinner because outdated cached files conflict with the latest release.',
    symptoms: [
      'The dashboard shows a blank or white screen',
      'A spinner never finishes',
      'Widgets are missing after a recent update',
    ],
    workaround: [
      'Hard refresh the page (Ctrl+Shift+R, or Cmd+Shift+R on Mac).',
      'Clear cached images and files for the application domain.',
      'Disable browser extensions that block scripts and retry.',
      'Try a private or incognito window to confirm the cache is the cause.',
    ],
    keywords: [
      'dashboard',
      'not loading',
      'blank',
      'spinner',
      'stuck',
      'cache',
      'cookies',
      'white screen',
      'slow',
    ],
    category: 'Performance',
    estimatedResolutionMinutes: 10,
    status: 'approved',
    version: 'v1.0',
    approvers: seedApprovers(),
    publishedOn: SEED_PUBLISHED_ON,
  },
  {
    id: 'KB-003',
    title: 'Missing records caused by incorrect filters',
    problem:
      'Records seem to have disappeared, but an active filter or date range is hiding them from the list.',
    symptoms: [
      'A list that normally has rows shows no results',
      'Recently created records are not showing',
      'Counts differ from what a colleague sees',
    ],
    workaround: [
      'Open the filter panel and click "Clear all filters".',
      'Widen the date range, for example to the last 90 days.',
      'Check that the correct workspace or team is selected.',
      'Sort by "Last modified" to find recently changed rows.',
    ],
    keywords: [
      'missing',
      'records',
      'disappeared',
      'not showing',
      'filter',
      'filters',
      'rows',
      'date range',
      'no results',
    ],
    category: 'Data',
    estimatedResolutionMinutes: 5,
    status: 'approved',
    version: 'v1.0',
    approvers: seedApprovers(),
    publishedOn: SEED_PUBLISHED_ON,
  },
  {
    id: 'KB-004',
    title: 'API timeout from temporary connectivity issues',
    problem:
      'Requests to the service time out because of a temporary network interruption or an overloaded gateway.',
    symptoms: [
      'Actions fail with a timeout or gateway message',
      'Requests work again after several minutes',
      'Errors appear on one network but not another',
    ],
    workaround: [
      'Wait one to two minutes and retry the action.',
      'Check that your network connection is stable and the VPN is connected.',
      'Retry from a different network to rule out a firewall.',
      'Check the status page for known incidents.',
    ],
    keywords: [
      'api',
      'api timeout',
      'timeout',
      'timed out',
      '504',
      '408',
      'network error',
      'connection',
      'gateway',
      'unreachable',
    ],
    category: 'Connectivity',
    estimatedResolutionMinutes: 15,
    status: 'approved',
    version: 'v1.0',
    approvers: seedApprovers(),
    publishedOn: SEED_PUBLISHED_ON,
  },
  {
    id: 'KB-005',
    title: 'Permission-related access problems',
    problem:
      'A page or action is unavailable because the current role does not include the required permission.',
    symptoms: [
      'An "access denied" or "forbidden" message appears',
      'Menu items visible to colleagues are missing',
      'Buttons are disabled or hidden',
    ],
    workaround: [
      'Note the page or action that is blocked.',
      'Check your assigned role under Settings > Profile.',
      'Ask your workspace administrator to grant the required permission.',
      'Sign out and back in after the role change is applied.',
    ],
    keywords: [
      'permission',
      'permissions',
      'access denied',
      'forbidden',
      '403',
      'not authorized',
      'role',
      'cannot see',
      'restricted',
    ],
    category: 'Access',
    estimatedResolutionMinutes: 20,
    status: 'approved',
    version: 'v1.0',
    approvers: seedApprovers(),
    publishedOn: SEED_PUBLISHED_ON,
  },
  {
    id: 'KB-006',
    title: 'File upload failures from size limits',
    problem:
      'An upload or import fails because the file exceeds the size limit or uses an unsupported format.',
    symptoms: [
      'The upload stops with an error message',
      'Large files fail while small files succeed',
      'An import reports a failed or rejected file',
    ],
    workaround: [
      'Check that the file is under the 25 MB limit.',
      'Compress the file or split it into smaller parts.',
      'Confirm the file type is supported (CSV, XLSX, PDF, PNG, JPG).',
      'Retry the upload after refreshing the page.',
    ],
    keywords: [
      'upload',
      'file',
      'attachment',
      'too large',
      'size limit',
      '413',
      'failed to upload',
      'import',
    ],
    category: 'Uploads',
    estimatedResolutionMinutes: 10,
    status: 'approved',
    version: 'v1.0',
    approvers: seedApprovers(),
    publishedOn: SEED_PUBLISHED_ON,
  },
  {
    id: 'KB-007',
    title: 'Slow application performance',
    problem:
      'Pages respond slowly because of heavy browser load, large data views, or too many open tabs.',
    symptoms: [
      'Pages take a long time to respond',
      'The interface freezes for a few seconds',
      'Large tables are slow to scroll',
    ],
    workaround: [
      'Close unused tabs and applications to free memory.',
      'Reduce the page size or narrow filters on large tables.',
      'Hard refresh the page and disable heavy browser extensions.',
      'Try a supported, up-to-date browser.',
    ],
    keywords: [
      'slow',
      'slowly',
      'responding slowly',
      'lag',
      'sluggish',
      'performance',
      'freezing',
      'delay',
      'not loading',
    ],
    category: 'Performance',
    estimatedResolutionMinutes: 15,
    status: 'approved',
    version: 'v1.0',
    approvers: seedApprovers(),
    publishedOn: SEED_PUBLISHED_ON,
  },
  {
    id: 'KB-008',
    title: 'Browser compatibility problems',
    problem:
      'Parts of the interface break in an unsupported or outdated browser version.',
    symptoms: [
      'The layout looks broken or overlapping',
      'Buttons do nothing when clicked',
      'The problem occurs in one browser only',
    ],
    workaround: [
      'Update the browser to the latest version.',
      'Switch to a supported browser (Chrome, Edge, Firefox, or Safari 16+).',
      'Disable extensions that modify page content.',
      'Reset the browser zoom level to 100%.',
    ],
    keywords: [
      'browser',
      'safari',
      'firefox',
      'internet explorer',
      'ie11',
      'layout broken',
      'unsupported',
      'button not working',
    ],
    category: 'Compatibility',
    estimatedResolutionMinutes: 10,
    status: 'approved',
    version: 'v1.0',
    approvers: seedApprovers(),
    publishedOn: SEED_PUBLISHED_ON,
  },
  {
    id: 'KB-009',
    title: 'Duplicate records from repeated submission',
    problem:
      'The same record is created more than once because a form was submitted repeatedly.',
    symptoms: [
      'Two identical entries appear after one save',
      'A form was clicked twice during a slow response',
      'Totals look higher than expected',
    ],
    workaround: [
      'Sort by creation time and identify the duplicate entries.',
      'Keep the earliest record and archive or delete the later copies.',
      'Wait for the confirmation message before clicking Save again.',
      'Report persistent duplicates so the data can be merged.',
    ],
    keywords: [
      'duplicate',
      'duplicated',
      'twice',
      'double',
      'repeated',
      'submitted twice',
      'double click',
    ],
    category: 'Data',
    estimatedResolutionMinutes: 10,
    status: 'approved',
    version: 'v1.0',
    approvers: seedApprovers(),
    publishedOn: SEED_PUBLISHED_ON,
  },
  {
    id: 'KB-010',
    title: 'Session timeout during inactivity',
    problem:
      'The application signs you out after a period of inactivity, which can discard unsaved changes.',
    symptoms: [
      'You are signed out after leaving the page idle',
      'Unsaved changes are lost after a break',
      'A "session timed out" message appears',
    ],
    workaround: [
      'Sign in again; the session timeout is 30 minutes of inactivity.',
      'Save work regularly, especially before long breaks.',
      'Keep the tab active while completing long forms.',
      'Ask your administrator whether the timeout can be extended.',
    ],
    keywords: [
      'timeout',
      'inactive',
      'idle',
      'logged out',
      'signed out automatically',
      'session timeout',
      'lost changes',
    ],
    category: 'Session',
    estimatedResolutionMinutes: 5,
    status: 'approved',
    version: 'v1.0',
    approvers: seedApprovers(),
    publishedOn: SEED_PUBLISHED_ON,
  },
  {
    id: 'KB-011',
    title: 'Unable to load custodians',
    problem:
      'The Custodians list or custodian stats fail to load, or show an error for the user.',
    symptoms: [
      'Custodians tab is empty or shows an error',
      "Custodian stats don't load on Legal Holds",
      'Access denied when opening a custodian',
    ],
    workaround: [
      'Check whether your role has the VIEW CUSTODIAN RBAC permission.',
      'If it is missing, enable VIEW CUSTODIAN for your role in adminIndex (Administration > Roles & Permissions).',
      'Sign out and sign back in, then try loading custodians again.',
    ],
    keywords: [
      'custodian',
      'custodians',
      'load custodians',
      'unable to load custodians',
      'custodian stats',
      'view custodian',
      'rbac',
      'permission',
      'access denied',
      'E-4102',
    ],
    category: 'Access',
    estimatedResolutionMinutes: 5,
    status: 'approved',
    version: 'v1.0',
    approvers: seedApprovers(),
    publishedOn: SEED_PUBLISHED_ON,
  },
];
