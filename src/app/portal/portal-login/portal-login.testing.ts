/** Test-only helpers for driving the portal login form. Not imported by app code, so never bundled. */
export const STAFF_LOGINS: Record<string, { email: string; password: string }> = {
  'Sam Carter': { email: 'sam.carter@exterro.com', password: 'Support@2026' },
  'Dev Patel': { email: 'dev.patel@exterro.com', password: 'Dev@2026' },
  'Priya Nair': { email: 'priya.nair@exterro.com', password: 'SupportLead@2026' },
  'Sathiaseelan Kuppusamy': { email: 'sathiaseelan.kuppusamy@exterro.com', password: 'EngLead@2026' },
};

export function fillLoginForm(root: ParentNode, email: string, password: string, remember = false): void {
  const set = (selector: string, value: string): void => {
    const el = root.querySelector<HTMLInputElement>(selector)!;
    el.value = value;
    el.dispatchEvent(new Event('input'));
  };
  set('#login-email', email);
  set('#login-password', password);
  const box = root.querySelector<HTMLInputElement>('input[name="remember"]')!;
  if (box.checked !== remember) {
    box.click();
  }
}

export function submitLoginForm(root: ParentNode): void {
  root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
}
