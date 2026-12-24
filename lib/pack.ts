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
 * Changes one file in the newest saved pack; `undefined` removes it. One change at a time, so that
 * two dashboard tabs don't overwrite each other.
 */
export async function changePack(
  baseUrl: string,
  id: number,
  change: (old?: PackFile) => PackFile | undefined,
): Promise<void> {
  await navigator.locks.request('pack', async () => {
    const packs = await readAll();
    const files = packs[baseUrl] ?? [];
    const at = files.findIndex((file) => file.id === id);
    const next = change(files[at]);
    if (next) {
      const note = next.note?.trim() ? next.note.slice(0, NOTE_MAX) : undefined;
      files.splice(at < 0 ? files.length : at, 1, { ...next, note });
    } else if (at >= 0) files.splice(at, 1);
    await browser.storage.local.set({ packs: { ...packs, [baseUrl]: files } });
  });
}
