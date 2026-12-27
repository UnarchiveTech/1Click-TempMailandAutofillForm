import { browser } from 'wxt/browser';
import { withLock } from '@/utils/mutex.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import type { Address } from '@/utils/types.js';
import { AUTOMATION_RUN_TTL } from './run-history.js';

const KEY = 'automationAddressCreations';
const LOCK = 'automation_address_creation_lock';
const LIMIT = 4096;

export type CreationTarget = Pick<Address, 'id' | 'address' | 'createdAt' | 'provider'>;
type Receipt = { key: string; time: number; target?: CreationTarget };

async function readReceipts(): Promise<Receipt[]> {
  const { [KEY]: raw } = await browser.storage.local.get(KEY);
  const now = Date.now();
  return Array.isArray(raw)
    ? raw
        .filter(
          (entry): entry is Receipt =>
            !!entry &&
            typeof entry.key === 'string' &&
            Number.isFinite(entry.time) &&
            entry.time <= now &&
            now - entry.time < AUTOMATION_RUN_TTL &&
            (entry.target === undefined ||
              (!!entry.target &&
                typeof entry.target.id === 'string' &&
                typeof entry.target.address === 'string' &&
                typeof entry.target.provider === 'string' &&
                Number.isFinite(entry.target.createdAt)))
        )
        .slice(-LIMIT)
    : [];
}

export async function getAddressCreationReceipt(key: string): Promise<Receipt | undefined> {
  return (await readReceipts()).find((entry) => entry.key === key);
}

export function matchesAddressCreation(address: Address, target: CreationTarget): boolean {
  return (
    address.id === target.id &&
    address.address === target.address &&
    address.provider === target.provider &&
    address.createdAt === target.createdAt &&
    address.accountStatus !== 'deleted'
  );
}

/** A claim without a committed inbox may have reached the provider. */
export function claimAutomatedAddressCreation(key: string): Promise<boolean> {
  return withLock(LOCK, async () => {
    const receipts = await readReceipts();
    if (receipts.some((entry) => entry.key === key)) return false;
    if (receipts.length >= LIMIT) throw new Error('automation-address-creation-limit');
    await writeWithRetry({ [KEY]: [...receipts, { key, time: Date.now() }] });
    return true;
  });
}

/** The receipt and the provider-issued inbox become durable in the same write. */
export function commitAutomatedAddressCreation(
  key: string,
  target: CreationTarget,
  commit: (patch: Record<string, unknown>) => Promise<void>
): Promise<void> {
  return withLock(LOCK, async () => {
    const receipts = await readReceipts();
    const active = receipts.find((entry) => entry.key === key);
    if (!active || active.target !== undefined)
      throw new Error('automation-address-creation-stale');
    const { id, address, createdAt, provider } = target;
    await commit({
      [KEY]: receipts.map((entry) =>
        entry === active ? { ...entry, target: { id, address, createdAt, provider } } : entry
      ),
    });
  });
}
