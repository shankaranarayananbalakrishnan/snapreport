import { TourStep } from './tour-step';

export const LEGAL_HOLD_TOUR: readonly TourStep[] = [
  { target: 'new-legal-hold', title: 'Start a new hold', content: 'Click + New to create a legal hold.', placement: 'bottom', isClickStep: true },
  { target: 'select-matter', title: 'Choose the matter', content: 'Pick the matter this hold belongs to. Type to search, then select one.', placement: 'right', waitForElement: true, allowInteraction: true },
  { target: 'select-template', title: 'Choose a template', content: 'The default Legal Hold Template works for most cases.', placement: 'right', allowInteraction: true },
  { target: 'create-next', title: 'Continue', content: 'Click Next to open the legal hold details.', placement: 'top', isClickStep: true },
  { target: 'hold-name', title: 'Name the hold', content: 'Give the hold a clear name, for example the case or project.', placement: 'bottom', waitForElement: true, allowInteraction: true },
  { target: 'issuing-officer-section', title: 'Issuing officer', content: 'Choose who the notice comes from. The title and email fill in automatically.', placement: 'top' },
  { target: 'notice-section', title: 'Notice', content: 'Edit the message custodians receive. Keep the acknowledgement link so they can confirm.', placement: 'top' },
  { target: 'follow-up-section', title: 'Follow-up notices', content: 'Set reminders and escalations for custodians who have not acknowledged.', placement: 'top' },
  { target: 'interviews-section', title: 'Interviews', content: 'Optionally attach questionnaires for custodian interviews.', placement: 'top' },
  { target: 'add-custodians', title: 'Add custodians', content: 'Click Add to choose the people who must preserve data.', placement: 'left', isClickStep: true },
  { target: 'custodian-selection', title: 'Select custodians', content: 'Tick one or more custodians in the list.', placement: 'top', waitForElement: true, allowInteraction: true },
  { target: 'confirm-custodians', title: 'Confirm', content: 'Click Add to put the selected custodians on the hold.', placement: 'top', isClickStep: true },
  { target: 'send-hold', title: 'Send the hold', content: 'Open the Send menu.', placement: 'bottom', isClickStep: true },
  { target: 'issue-to-custodians', title: 'Issue to custodians', content: 'Choose Issue to Custodians/NCDS. Name, issuing officer and at least one custodian are required.', placement: 'left', waitForElement: true, isClickStep: true },
  { target: 'confirm-issue', title: 'Confirm issue', content: 'Click OK to issue the hold to your custodians.', placement: 'top', waitForElement: true, isClickStep: true },
];
