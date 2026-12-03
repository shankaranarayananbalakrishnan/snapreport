/**
 * Demo-only portal credentials (frontend prototype). Passwords are stored as hashes, never as literals.
 * `sha256` is the primary check; `fallback` (FNV-1a 32-bit) is used only when `crypto.subtle` is unavailable.
 * The demo passwords are listed in PORTAL_CREDENTIALS.md.
 */
export interface PortalCredential {
  userId: string;
  email: string;
  sha256: string;
  fallback: string;
}

export const PORTAL_CREDENTIALS: readonly PortalCredential[] = [
  {
    userId: 'u-support',
    email: 'sam.carter@exterro.com',
    sha256: 'ed544a7f311a816dc2c7aa4b367559549f64910bb047993b229725611ffc3d44',
    fallback: 'b8a349da',
  },
  {
    userId: 'u-dev',
    email: 'dev.patel@exterro.com',
    sha256: 'f237a9444183a0a2bfa38677507e6f530067efa700adfcfab67881faccfbb3f4',
    fallback: '087b5a1e',
  },
  {
    userId: 'u-support-lead',
    email: 'priya.nair@exterro.com',
    sha256: '48e5f33445f99b768b71c729dad975c59abaa98860fc3c743c13bbad7421071d',
    fallback: '550741e8',
  },
  {
    userId: 'u-eng-lead',
    email: 'sathiaseelan.kuppusamy@exterro.com',
    sha256: '7c0eb0e349fd76514411eeda6d3eee43285c7d01f9c4139835697761ea5fcc4e',
    fallback: '2d88199d',
  },
];

/** FNV-1a 32-bit hash as 8 hex chars. */
export function fallbackHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** SHA-256 hex via crypto.subtle, or null when unavailable. */
export async function sha256Hex(text: string): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    return null;
  }
  try {
    const buf = await subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

/** Returns the matching user id, or null for unknown email or wrong password. */
export async function verifyCredentials(email: string, password: string): Promise<string | null> {
  const cred = PORTAL_CREDENTIALS.find((c) => c.email === email.trim().toLowerCase());
  const sha = await sha256Hex(password);
  const ok = cred ? (sha !== null ? sha === cred.sha256 : fallbackHash(password) === cred.fallback) : false;
  return ok && cred ? cred.userId : null;
}
