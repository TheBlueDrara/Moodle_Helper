/**
 * Saving a course's class files together, to be dragged into NotebookLM (docs/NOTEBOOK.md): read
 * from Moodle, check, and hand to Chrome one at a time. Nothing about it is saved.
 */
import { MoodleError, request } from '../moodle/moodleClient';

export const MAX_BYTES = 209_715_200;
/** The free account's room in one notebook. */
export const MAX_SOURCES = 50;

/** What NotebookLM takes, by the file's ending. */
const ACCEPTED = new Set(
  [
    'pdf docx pptx txt md csv epub',
    'avif bmp gif heic heif ico jp2 jpe jpeg jpg png tif tiff webp',
    '3g2 3gp aac aif aifc aiff amr au avi cda m4a mid mp3 mp4 mpeg ogg opus ra ram snd wav wma',
  ]
    .join(' ')
    .split(' '),
);

export const accepted = (ending: string) => ACCEPTED.has(ending.toLowerCase());

/** A file or folder name that Windows and Chrome take. */
export function safeName(name: string, fallback: string, max = 100): string {
  const trim = (text: string) => text.replace(/^[\s.~]+|[\s.~]+$/g, '');
  const clean = name
    // Control characters, and the invisible direction marks, which Chrome refuses.
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/[<>:"/\\|?*~]/g, '-');
  // By whole characters, never half of one.
  let cut = '';
  for (const char of trim(clean)) {
    if (cut.length + char.length > max) break;
    cut += char;
  }
  const safe = trim(cut) || fallback;
  return /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])\s*(\.|$)/i.test(safe) ? `_${safe}` : safe;
}

/** The name in Moodle with the real file's ending, once. */
export function fileName(name: string, ending: string, fallback: string): string {
  const dot = `.${ending.toLowerCase()}`;
  const stem = name.toLowerCase().endsWith(dot) ? name.slice(0, -dot.length) : name;
  return safeName(stem, fallback, 100 - dot.length) + dot;
}

/** Two files of one course with the same name are told apart by their section. */
export function fileNames(files: { id: number; name: string; section?: string }[]) {
  const times = new Map<string, number>();
  for (const { name } of files) times.set(name, (times.get(name) ?? 0) + 1);
  // Two of one name in one section: Chrome numbers them.
  return new Map(
    files.map((f) => [
      f.id,
      times.get(f.name)! > 1 && f.section ? `${f.section} – ${f.name}` : f.name,
    ]),
  );
}

export type Problem =
  { kind: 'type'; type: string } | { kind: 'big'; size: number } | { kind: 'page' | 'download' };

export type Result = { kind: 'done'; id: number } | { kind: 'save' | 'stopped' } | Problem;

async function loggedIn(baseUrl: string): Promise<boolean> {
  try {
    const html = await request(`${baseUrl}/my/`);
    return Number(/"userId":"?(\d+)/.exec(html)?.[1]) > 0;
  } catch (error) {
    return !(error instanceof MoodleError && error.code === 'NOT_LOGGED_IN');
  }
}

/** A file only when Moodle's own file address answered. */
export async function readFile(
  baseUrl: string,
  url: string,
  stop: AbortSignal,
): Promise<{ file: Blob; ending: string } | Problem | { kind: 'login' | 'stopped' }> {
  const not = async (kind: 'page' | 'download') =>
    (await loggedIn(baseUrl)) ? { kind } : { kind: 'login' as const };
  if (!url.startsWith(`${baseUrl}/`)) return { kind: 'download' };
  try {
    const response = await fetch(url, {
      credentials: 'include',
      signal: AbortSignal.any([stop, AbortSignal.timeout(600_000)]),
    });
    // An unread body keeps the connection.
    const drop = () => response.body?.cancel();
    if (!response.ok || !response.url.startsWith(`${baseUrl}/pluginfile.php/`)) {
      await drop();
      return await not(response.ok ? 'page' : 'download');
    }
    const type = response.headers.get('Content-Type')?.split(';')[0]!.trim().toLowerCase() ?? '';
    if (type === 'text/html') {
      await drop();
      return await not('page');
    }
    const last = new URL(response.url).pathname.split('/').at(-1)!;
    const ending = /\.([A-Za-z0-9]+)$/.exec(last)?.[1] ?? '';
    if (!accepted(ending)) {
      await drop();
      return { kind: 'type', type: ending.toUpperCase() || type };
    }
    const size = Number(response.headers.get('Content-Length'));
    if (size > MAX_BYTES) {
      await drop();
      return { kind: 'big', size };
    }
    const file = await response.blob();
    return file.size > MAX_BYTES ? { kind: 'big', size: file.size } : { file, ending };
  } catch {
    return stop.aborted ? { kind: 'stopped' } : await not('download');
  }
}

/** Over only when Chrome says so. A stop cancels, and Chrome removes the partial file. */
async function save(file: Blob, filename: string, stop: AbortSignal): Promise<Result> {
  const url = URL.createObjectURL(file);
  let listener: Parameters<typeof browser.downloads.onChanged.addListener>[0] | undefined;
  let cancel: (() => void) | undefined;
  try {
    const id = await browser.downloads.download({
      url,
      filename,
      // Or a Chrome that asks where to save would open a window for every file.
      saveAs: false,
      conflictAction: 'uniquify',
    });
    const state = await new Promise<string>((resolve) => {
      // A small file may be over before anyone listens: then only the search knows.
      const look = () =>
        void browser.downloads.search({ id }).then(([item]) => {
          if (item?.state !== 'in_progress') resolve(item?.state ?? 'interrupted');
        });
      listener = (delta) => {
        const now = delta.state?.current;
        if (delta.id === id && now && now !== 'in_progress') resolve(now);
      };
      browser.downloads.onChanged.addListener(listener);
      cancel = () => void browser.downloads.cancel(id).then(look);
      stop.addEventListener('abort', cancel);
      if (stop.aborted) cancel();
      else look();
    });
    if (state === 'complete') return { kind: 'done', id };
    return { kind: stop.aborted ? 'stopped' : 'save' };
  } catch {
    return { kind: stop.aborted ? 'stopped' : 'save' };
  } finally {
    if (listener) browser.downloads.onChanged.removeListener(listener);
    if (cancel) stop.removeEventListener('abort', cancel);
    URL.revokeObjectURL(url);
  }
}

export interface Download {
  baseUrl: string;
  /** Under the name it gets, without an ending. */
  files: { url: string; name: string }[];
  /** Under the downloads folder. */
  folder: string;
  /** For a name with nothing left in it. */
  fallback: string;
  stop: AbortSignal;
  onFile: (index: number) => void;
  /** The Moodle login is gone. Resolves to whether to go on. */
  onPause: () => Promise<boolean>;
}

async function run(to: Download): Promise<Result[]> {
  const results: Result[] = to.files.map(() => ({ kind: 'stopped' }));
  for (const [i, { url, name }] of to.files.entries()) {
    if (to.stop.aborted) break;
    to.onFile(i);
    let read = await readFile(to.baseUrl, url, to.stop);
    while ('kind' in read && read.kind === 'login') {
      if (to.stop.aborted || !(await to.onPause())) return results;
      read = await readFile(to.baseUrl, url, to.stop);
    }
    results[i] =
      'kind' in read
        ? (read as Result)
        : await save(
            read.file,
            `${to.folder}/${fileName(name, read.ending, to.fallback)}`,
            to.stop,
          );
  }
  return results;
}

/** One lock for all the dashboard tabs: never two downloadings at once. */
export async function download(to: Download): Promise<Result[] | 'busy'> {
  return await navigator.locks.request('class-files', { ifAvailable: true }, async (lock) =>
    lock ? run(to) : ('busy' as const),
  );
}
