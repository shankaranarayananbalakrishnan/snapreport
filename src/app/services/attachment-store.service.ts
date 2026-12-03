import { Injectable } from '@angular/core';

const DB_NAME = 'snapreport';
const STORE_NAME = 'attachments';

export interface StoredAttachment {
  id: string;
  blob: Blob;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
}

/**
 * IndexedDB store for attachment binaries, keyed by attachment id. Shared between the product
 * panel and the Ticket Portal (other tab). Has no dependencies on other app services.
 * When IndexedDB is unavailable every call resolves quietly (put -> false, get -> undefined).
 */
@Injectable({ providedIn: 'root' })
export class AttachmentStoreService {
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private readonly urls = new Map<string, string>();

  get available(): boolean {
    try {
      return typeof indexedDB !== 'undefined' && indexedDB !== null;
    } catch {
      return false;
    }
  }

  async put(id: string, blob: Blob, fileName: string, mimeType?: string): Promise<boolean> {
    const record: StoredAttachment = {
      id,
      blob,
      mimeType: mimeType || blob.type || 'application/octet-stream',
      fileName,
      sizeBytes: blob.size,
    };
    const res = await this.run('readwrite', (s) => s.put(record));
    if (res) {
      this.revokeUrl(id);
    }
    return res !== null;
  }

  async get(id: string): Promise<StoredAttachment | undefined> {
    const res = await this.run('readonly', (s) => s.get(id));
    return (res?.result as StoredAttachment | undefined) ?? undefined;
  }

  /** Object URL for the stored blob (cached until the entry is replaced or removed). */
  async getUrl(id: string): Promise<string | undefined> {
    const cached = this.urls.get(id);
    if (cached) {
      return cached;
    }
    const rec = await this.get(id);
    if (!rec) {
      return undefined;
    }
    const url = URL.createObjectURL(rec.blob);
    this.urls.set(id, url);
    return url;
  }

  async delete(id: string): Promise<void> {
    this.revokeUrl(id);
    await this.run('readwrite', (s) => s.delete(id));
  }

  async clear(): Promise<void> {
    [...this.urls.keys()].forEach((id) => this.revokeUrl(id));
    await this.run('readwrite', (s) => s.clear());
  }

  private revokeUrl(id: string): void {
    const url = this.urls.get(id);
    if (url) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* ignore */
      }
      this.urls.delete(id);
    }
  }

  private open(): Promise<IDBDatabase | null> {
    if (!this.dbPromise) {
      this.dbPromise = new Promise<IDBDatabase | null>((resolve) => {
        if (!this.available) {
          resolve(null);
          return;
        }
        try {
          const req = indexedDB.open(DB_NAME, 1);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
              db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
          req.onblocked = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    }
    return this.dbPromise;
  }

  /** Runs one request; resolves with its result, or null on any failure. */
  private async run(
    mode: IDBTransactionMode,
    fn: (store: IDBObjectStore) => IDBRequest,
  ): Promise<{ result: unknown } | null> {
    const db = await this.open();
    if (!db) {
      return null;
    }
    return new Promise<{ result: unknown } | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, mode);
        const req = fn(tx.objectStore(STORE_NAME));
        tx.oncomplete = () => resolve({ result: req.result });
        tx.onerror = () => resolve(null);
        tx.onabort = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
}

