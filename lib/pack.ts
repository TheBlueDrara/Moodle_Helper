/** The files a student starred, each with an optional note. Stays in this browser. */

export const NOTE_MAX = 300;

export interface PackFile {
  /** Moodle's module ID. */
  id: number;
  /** `name` is Moodle's full one. */
  course: { id: number; name: string };
  name: string;
  section?: string;
  url: string;
  added: number;
  /** Plain text. Never logged, never sent. */
  note?: string;
}

/** By Moodle address: unlike the other saved data, notes can't be loaded again. */
async function readAll() {
  const { packs } = await browser.storage.local.get('packs');
  return (packs ?? {}) as Record<string, PackFile[]>;
}

/** In the order they were added. */
export const readPack = async (baseUrl: string): Promise<PackFile[]> =>
  (await readAll())[baseUrl] ?? [];

/**
 * Changes one entry of a list that is saved by Moodle address; `undefined` removes it. It reads the
 * newest list inside a lock, so that two dashboard tabs don't overwrite each other.
 */
export async function changeSaved<T extends { id: number }>(
  key: string,
  baseUrl: string,
  id: number,
  change: (old?: T) => T | undefined,
): Promise<void> {
  await navigator.locks.request(key, async () => {
    const all = ((await browser.storage.local.get(key))[key] ?? {}) as Record<string, T[]>;
    const list = all[baseUrl] ?? [];
    const at = list.findIndex((entry) => entry.id === id);
    const next = change(list[at]);
    if (next) list.splice(at < 0 ? list.length : at, 1, next);
    else if (at >= 0) list.splice(at, 1);
    await browser.storage.local.set({ [key]: { ...all, [baseUrl]: list } });
  });
}

export const changePack = (
  baseUrl: string,
  id: number,
  change: (old?: PackFile) => PackFile | undefined,
) =>
  changeSaved<PackFile>('packs', baseUrl, id, (old) => {
    const next = change(old);
    const note = next?.note?.trim() ? next.note.slice(0, NOTE_MAX) : undefined;
    return next && { ...next, note };
  });

/** Module IDs of the files the user hid from the files tab, by Moodle address. */
async function readAllHidden() {
  const { hidden } = await browser.storage.local.get('hidden');
  return (hidden ?? {}) as Record<string, number[]>;
}

export const readHidden = async (baseUrl: string): Promise<number[]> =>
  (await readAllHidden())[baseUrl] ?? [];

/** Only a user's click calls this: a file that is gone for a while stays hidden. */
export async function setHidden(baseUrl: string, id: number, hidden: boolean): Promise<void> {
  await navigator.locks.request('hidden', async () => {
    const all = await readAllHidden();
    const ids = new Set(all[baseUrl]);
    if (hidden) ids.add(id);
    else ids.delete(id);
    await browser.storage.local.set({ hidden: { ...all, [baseUrl]: [...ids] } });
  });
}
