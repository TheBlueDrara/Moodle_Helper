/**
 * Saving a course's class files together, as one ZIP (docs/DOWNLOADS.md) or as loose files to be
 * dragged into NotebookLM (docs/NOTEBOOK.md): read from Moodle one at a time and hand to Chrome.
 * Nothing about it is saved.
 */
import { MoodleError, request } from '../moodle/moodleClient';
import { zip } from '../zip';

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

/** For showing only: in Hebrew text "1.pdf" would be drawn with the ending on the wrong side. */
export const shownName = (name: string) => name.replace(/(\d+\.[a-z0-9]+)$/i, '\u200e$1');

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

const endingOf = (name: string) => /\.([A-Za-z0-9]+)$/.exec(name)?.[1] ?? '';

/** The name in Moodle with the real file's ending, once. */
export function fileName(name: string, ending: string, fallback: string): string {
  if (!ending) return safeName(name, fallback);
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

/** Why NotebookLM does not take a file. `type`: '' when there is no ending. */
export type Unfit = { kind: 'type'; type: string } | { kind: 'big' };

export type Problem = { kind: 'page' | 'download' | 'folder' | 'full' };

export type Result =
  { kind: 'done'; id: number; unfit?: Unfit } | { kind: 'save' | 'stopped' } | Problem;

export async function loggedIn(baseUrl: string): Promise<boolean> {
  try {
    const html = await request(`${baseUrl}/my/`);
    return Number(/"userId":"?(\d+)/.exec(html)?.[1]) > 0;
  } catch (error) {
    return !(error instanceof MoodleError && error.code === 'NOT_LOGGED_IN');
  }
}

/** A file only when Moodle's own file address answered. `notebook`: why NotebookLM won't take it. */
export async function readFile(
  baseUrl: string,
  url: string,
  stop: AbortSignal,
): Promise<
  { file: Blob; ending: string; notebook?: Unfit } | Problem | { kind: 'login' | 'stopped' }
> {
  const not = async (kind: 'page' | 'download') =>
    (await loggedIn(baseUrl)) ? { kind } : { kind: 'login' as const };
  if (!url.startsWith(`${baseUrl}/`)) return { kind: 'download' };
  try {
    const response = await fetch(url, {
      credentials: 'include',
      signal: AbortSignal.any([stop, AbortSignal.timeout(600_000)]),
    });
    if (!response.ok || !response.url.startsWith(`${baseUrl}/pluginfile.php/`)) {
      // An unread body keeps the connection.
      await response.body?.cancel();
      return await not(response.ok ? 'page' : 'download');
    }
    const ending = endingOf(new URL(response.url).pathname.split('/').at(-1)!);
    const type = response.headers.get('Content-Type')?.split(';')[0]!.trim().toLowerCase();
    const file = await response.blob();
    const notebook: Unfit | undefined =
      type === 'text/html' || !accepted(ending)
        ? { kind: 'type', type: type === 'text/html' ? 'HTML' : ending.toUpperCase() }
        : file.size > MAX_BYTES
          ? { kind: 'big' }
          : undefined;
    return { file, ending, notebook };
  } catch {
    return stop.aborted ? { kind: 'stopped' } : await not('download');
  }
}

const decode = (part: string) => {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
};

/**
 * What is inside a folder, from the addresses of its page's links only. Each part of a path goes
 * through `safeName`, so nothing leaves the folder.
 */
export async function readFolder(
  baseUrl: string,
  url: string,
  stop: AbortSignal,
  fallback: string,
): Promise<
  { files: { url: string; path: string[] }[] } | { kind: 'folder' | 'login' | 'stopped' }
> {
  const id = URL.canParse(url) ? new URL(url).searchParams.get('id') : null;
  if (!id) return { kind: 'folder' };
  const page = `${baseUrl}/mod/folder/view.php?id=${encodeURIComponent(id)}`;
  let html: string;
  try {
    html = await request(page, { signal: AbortSignal.any([stop, AbortSignal.timeout(20_000)]) });
  } catch (error) {
    if (stop.aborted) return { kind: 'stopped' };
    // A folder shown on the course page redirects too: a lost login only if /my/ says so.
    const lost = error instanceof MoodleError && error.code === 'NOT_LOGGED_IN';
    return { kind: lost && !(await loggedIn(baseUrl)) ? 'login' : 'folder' };
  }
  const document = new DOMParser().parseFromString(html, 'text/html');
  if (!document.querySelector('[id^=folder_tree], .foldertree, form[action*="/mod/folder/"]')) {
    return { kind: 'folder' };
  }
  const files = new Map<string, { url: string; path: string[] }>();
  const prefix = `${baseUrl}/pluginfile.php/`;
  for (const link of document.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href')!;
    if (!URL.canParse(href, page)) continue;
    const address = new URL(href, page).href;
    if (!address.startsWith(prefix)) continue;
    const inside = /^\d+\/mod_folder\/content\/\d+\/([^?#]+)/.exec(address.slice(prefix.length));
    if (!inside) continue;
    const parts = inside[1]!.split('/').map(decode);
    const last = parts.pop()!;
    files.set(address.split(/[?#]/)[0]!, {
      url: address,
      path: [
        ...parts.map((part) => safeName(part, fallback)),
        fileName(last, endingOf(last), fallback),
      ],
    });
  }
  return { files: [...files.values()] };
}

/** No two paths alike, as Windows compares them, and no file named as a folder. */
export function uniquePaths(paths: string[]): string[] {
  const taken = new Set<string>();
  for (const path of paths) {
    const parts = path.toLowerCase().split('/');
    parts.pop();
    parts.forEach((_, i) => taken.add(parts.slice(0, i + 1).join('/')));
  }
  return paths.map((path) => {
    const [, stem, ending] = /^(.*?)((?:\.[A-Za-z0-9]+)?)$/s.exec(path)!;
    let free = path;
    for (let n = 2; taken.has(free.toLowerCase()); n++) free = `${stem} (${n})${ending}`;
    taken.add(free.toLowerCase());
    return free;
  });
}

/** How Chrome says it ended. A stop cancels, and Chrome removes the partial file. */
export async function settled(id: number, stop: AbortSignal): Promise<string> {
  let listener: Parameters<typeof browser.downloads.onChanged.addListener>[0] | undefined;
  let cancel: (() => void) | undefined;
  try {
    return await new Promise<string>((resolve) => {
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
  } finally {
    if (listener) browser.downloads.onChanged.removeListener(listener);
    if (cancel) stop.removeEventListener('abort', cancel);
  }
}

/** Over only when Chrome says so. */
async function save(file: Blob, filename: string, stop: AbortSignal): Promise<Result> {
  const url = URL.createObjectURL(file);
  try {
    const id = await browser.downloads.download({
      url,
      filename,
      // Or a Chrome that asks where to save would open a window for every file.
      saveAs: false,
      conflictAction: 'uniquify',
    });
    if ((await settled(id, stop)) === 'complete') return { kind: 'done', id };
    return { kind: stop.aborted ? 'stopped' : 'save' };
  } catch {
    return { kind: stop.aborted ? 'stopped' : 'save' };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export interface Download {
  baseUrl: string;
  /** What was ticked: files, and folders, under the name each gets, without an ending. */
  items: { url: string; name: string; folder?: boolean }[];
  /** One ZIP, loose files (with a note for NotebookLM), or a single file as it is. */
  mode: 'zip' | 'loose' | 'single';
  /** The course's name, safe: the folder of the files, or the ZIP's name. */
  course: string;
  /** For a name with nothing left in it. */
  fallback: string;
  stop: AbortSignal;
  onFolder: (name: string) => void;
  onFile: (at: number, total: number, name: string) => void;
  onZip: () => void;
  /** The Moodle login is gone. Resolves to whether to go on. */
  onPause: () => Promise<boolean>;
}

/** One file, or a folder that gave none. */
export interface Row {
  /** Its place in `items`. */
  item: number;
  name: string;
  url: string;
  result: Result;
}

export interface Outcome {
  rows: Row[];
  /** Folders with nothing inside. */
  empty: string[];
  /** The one file that came down, a ZIP or a single file, by Chrome's name for it. */
  saved?: string;
}

interface Unit extends Row {
  /** Its path in the ZIP. */
  path: string;
  folder?: boolean;
}

async function run(to: Download): Promise<Outcome> {
  const empty: string[] = [];
  let paused = false;
  /** Pauses for as long as the login is gone; undefined: not going on. */
  async function ask<T extends object>(read: () => Promise<T>): Promise<T | undefined> {
    let got = await read();
    while ('kind' in got && got.kind === 'login') {
      if (to.stop.aborted || !(await to.onPause())) {
        paused = true;
        return undefined;
      }
      got = await read();
    }
    return got;
  }

  // Folders first, so that the total is right from the start.
  const units: Unit[] = [];
  for (const [item, { url, name, folder }] of to.items.entries()) {
    const unit: Unit = { item, name, url, folder, path: name, result: { kind: 'stopped' } };
    if (!folder || paused || to.stop.aborted) {
      units.push(unit);
      continue;
    }
    to.onFolder(name);
    const read = await ask(() => readFolder(to.baseUrl, url, to.stop, to.fallback));
    if (!read || 'kind' in read) {
      units.push(read ? { ...unit, result: { kind: read.kind as 'folder' | 'stopped' } } : unit);
      continue;
    }
    if (!read.files.length) empty.push(name);
    for (const file of read.files) {
      units.push({
        item,
        name: `${name} – ${file.path.at(-1)}`,
        url: file.url,
        path: [safeName(name, to.fallback), ...file.path].join('/'),
        result: { kind: 'stopped' },
      });
    }
  }

  const files = units.filter((u) => !u.folder);
  const read: { unit: Unit; blob: Blob; ending: string }[] = [];
  for (const [i, unit] of files.entries()) {
    if (paused || to.stop.aborted) break;
    to.onFile(i, files.length, unit.name);
    const got = await ask(() => readFile(to.baseUrl, unit.url, to.stop));
    if (!got) break;
    if ('kind' in got) unit.result = got as Result;
    else if (to.mode === 'zip') read.push({ unit, blob: got.file, ending: got.ending });
    else {
      const name = fileName(unit.name, got.ending, to.fallback);
      const result = await save(got.file, `Moodle Helper/${to.course}/${name}`, to.stop);
      unit.result =
        to.mode === 'loose' && result.kind === 'done' ? { ...result, unfit: got.notebook } : result;
    }
  }

  let zipId: number | undefined;
  // Nothing of a stopped ZIP is saved.
  if (read.length && !paused && !to.stop.aborted) {
    to.onZip();
    // A folder's files have their ending already; a plain file gets the real one.
    const paths = uniquePaths(
      read.map(({ unit, ending }) =>
        unit.path.includes('/') ? unit.path : fileName(unit.name, ending, to.fallback),
      ),
    );
    let result: Result = { kind: 'save' };
    let left: number[] = [];
    try {
      const made = await zip(read.map(({ blob }, i) => ({ path: paths[i]!, blob })));
      left = made.left;
      if (left.length < read.length && !to.stop.aborted) {
        result = await save(made.file, `Moodle Helper/${to.course}.zip`, to.stop);
      }
    } catch (error) {
      console.warn('ZIP failed', error instanceof Error ? error.name : '');
    }
    if (to.stop.aborted && result.kind !== 'done') result = { kind: 'stopped' };
    if (result.kind === 'done') zipId = result.id;
    read.forEach(({ unit }, i) => {
      unit.result = left.includes(i) ? { kind: 'full' } : result;
    });
  }

  const id =
    to.mode === 'loose'
      ? undefined
      : (zipId ?? units.map((u) => u.result).find((r) => r.kind === 'done')?.id);
  const [item] = id === undefined ? [] : await browser.downloads.search({ id });
  return {
    rows: units.map(({ item, name, url, result }) => ({ item, name, url, result })),
    empty,
    saved: item?.filename.split(/[\\/]/).at(-1),
  };
}

/** One lock for all the dashboard tabs: never two downloadings at once. */
export async function download(to: Download): Promise<Outcome | 'busy'> {
  return await navigator.locks.request('class-files', { ifAvailable: true }, async (lock) =>
    lock ? run(to) : ('busy' as const),
  );
}
