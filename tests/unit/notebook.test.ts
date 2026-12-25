import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { toSearchItems } from '../../lib/moodle/search';
import {
  accepted,
  download,
  fileName,
  fileNames,
  MAX_BYTES,
  readFile,
  safeName,
  type Download,
} from '../../lib/notebook/download';

const BASE = 'https://mock.colman.ac.il';

/** A pretend Chrome: what a download ends as, by its number. */
let ends: ('complete' | 'interrupted' | 'in_progress')[];
let saved: { id: number; filename: string; state: string }[];
let cancelled: number[];

beforeEach(() => {
  fakeBrowser.reset();
  ends = [];
  saved = [];
  cancelled = [];
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: (_: string, __: object, run: (lock: object) => unknown) => Promise.resolve(run({})),
    },
  });
  Object.assign(browser, {
    downloads: {
      // Over before anyone listens: only the search knows.
      download: async ({ filename }: { filename: string }) => {
        const id = saved.length + 1;
        saved.push({ id, filename, state: ends.shift() ?? 'complete' });
        return id;
      },
      search: async ({ id }: { id: number }) => saved.filter((d) => d.id === id),
      cancel: async (id: number) => {
        cancelled.push(id);
        saved[id - 1]!.state = 'interrupted';
      },
      onChanged: { addListener() {}, removeListener() {} },
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

function answer(url: string, body: BodyInit | null, headers: Record<string, string> = {}) {
  const response = new Response(body, { headers });
  Object.defineProperty(response, 'url', { value: url });
  return response;
}

interface World {
  /** What /pluginfile.php/ answers, by the module's ID. */
  files: Record<string, [name: string, type?: string, headers?: Record<string, string>]>;
  loggedOut?: boolean;
}

function moodle(world: World) {
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === `${BASE}/my/`) return answer(url, world.loggedOut ? 'login' : '"userId":7');
    if (world.loggedOut) throw new TypeError('redirected to another origin');
    const id = new URL(url).searchParams.get('id')!;
    const [name, type = 'application/pdf', headers] = world.files[id]!;
    return answer(`${BASE}/pluginfile.php/1/mod_resource/${name}`, 'x', {
      'Content-Type': type,
      ...headers,
    });
  });
}

const file = (id: number, name = `f${id}`) => ({
  url: `${BASE}/mod/resource/view.php?id=${id}`,
  name,
});
function run(more: Partial<Download> = {}) {
  return download({
    baseUrl: BASE,
    files: [file(1)],
    folder: 'Moodle Helper/course',
    fallback: 'file',
    stop: new AbortController().signal,
    onFile() {},
    onPause: async () => false,
    ...more,
  });
}
const kinds = async (results: ReturnType<typeof run>) => {
  const done = await results;
  return done === 'busy' ? done : done.map((r) => r.kind);
};

describe('names', () => {
  it.each([
    ['a<b>c:d"e/f\\g|h?i*j', 'a-b-c-d-e-f-g-h-i-j'],
    ['  .שם.  ', 'שם'],
    ['א\u200fב\u202eג\u2066ד\u0007\n', 'אבגד'],
    ['CON', '_CON'],
    ['nul.txt', '_nul.txt'],
    ['com1', '_com1'],
    ['console', 'console'],
    [' ... ', 'fallback'],
    ['\u200e', 'fallback'],
  ])('%j', (name, safe) => {
    expect(safeName(name, 'fallback')).toBe(safe);
  });

  it('cuts a long name, never the ending and never half a character', () => {
    const long = fileName('מ'.repeat(300), 'docx', 'f');
    expect(long).toHaveLength(100);
    expect(long.endsWith('.docx')).toBe(true);
    expect(safeName(`${'a'.repeat(99)}😀`, 'f')).toBe('a'.repeat(99));
  });

  it('puts the ending once', () => {
    expect(fileName('מצגת 1', 'PDF', 'f')).toBe('מצגת 1.pdf');
    expect(fileName('slides.PDF', 'pdf', 'f')).toBe('slides.pdf');
    expect(fileName('.pdf', 'pdf', 'קובץ')).toBe('קובץ.pdf');
  });

  it('tells two files of one name apart by their section', () => {
    const names = fileNames([
      { id: 1, name: 'מצגת 1', section: 'שבוע 1' },
      { id: 2, name: 'מצגת 1', section: 'שבוע 2' },
      { id: 3, name: 'סילבוס', section: 'כללי' },
    ]);
    expect([...names.values()]).toEqual(['שבוע 1 – מצגת 1', 'שבוע 2 – מצגת 1', 'סילבוס']);
  });

  it('knows the endings NotebookLM takes', () => {
    expect(['pdf', 'DOCX', 'mp4', 'jpe', 'wma'].every(accepted)).toBe(true);
    expect(['xlsx', 'html', 'zip', 'doc', ''].some(accepted)).toBe(false);
  });

  it('marks an item with a completion setting', () => {
    const cm = [
      { id: '1', name: 'a', completionstate: 0 },
      { id: '2', name: 'b' },
    ];
    expect(toSearchItems({ section: [], cm }, BASE, 1).map((i) => i.tracked)).toEqual([
      true,
      undefined,
    ]);
  });
});

describe('reading from Moodle', () => {
  const read = () => readFile(BASE, file(1).url, new AbortController().signal);

  it('goes by the ending of the real file', async () => {
    moodle({ files: { 1: ['a%20b.pdf', 'application/x-forcedownload'] } });
    expect(await read()).toMatchObject({ ending: 'pdf' });
    moodle({ files: { 1: ['a.xlsx', 'application/pdf'] } });
    expect(await read()).toEqual({ kind: 'type', type: 'XLSX' });
  });

  it('refuses a web page and another address', async () => {
    moodle({ files: { 1: ['a.pdf', 'text/html; charset=utf-8'] } });
    expect(await read()).toEqual({ kind: 'page' });
    vi.stubGlobal('fetch', async (url: string) =>
      url.endsWith('/my/') ? answer(url, '"userId":7') : answer(`${BASE}/course/a.pdf`, 'x'),
    );
    expect(await read()).toEqual({ kind: 'page' });
  });

  it('refuses a file that is too big, by the header and by its real size', async () => {
    const header = { 'Content-Length': String(MAX_BYTES + 1) };
    moodle({ files: { 1: ['a.pdf', 'application/pdf', header] } });
    expect(await read()).toEqual({ kind: 'big', size: MAX_BYTES + 1 });
    vi.stubGlobal('fetch', async () => {
      const response = answer(`${BASE}/pluginfile.php/1/a.pdf`, 'x');
      response.blob = async () => ({ size: MAX_BYTES + 2 }) as Blob;
      return response;
    });
    expect(await read()).toEqual({ kind: 'big', size: MAX_BYTES + 2 });
  });

  it('knows a login that ran out', async () => {
    moodle({ files: {}, loggedOut: true });
    expect(await read()).toEqual({ kind: 'login' });
  });
});

describe('a downloading', () => {
  it('saves each file under the folder, and counts only what Chrome completed', async () => {
    moodle({ files: { 1: ['a.pdf'], 2: ['b.pdf'], 3: ['c.xlsx'] } });
    ends = ['complete', 'interrupted'];
    expect(await kinds(run({ files: [file(1), file(2), file(3)] }))).toEqual([
      'done',
      'save',
      'type',
    ]);
    expect(saved.map((d) => d.filename)).toEqual([
      'Moodle Helper/course/f1.pdf',
      'Moodle Helper/course/f2.pdf',
    ]);
  });

  it('pauses when the login is gone, and goes on with the rest', async () => {
    const world: World = { files: { 1: ['a.pdf'], 2: ['b.pdf'] } };
    moodle(world);
    const onPause = vi.fn(async () => {
      world.loggedOut = false;
      return true;
    });
    const sent = run({
      files: [file(1), file(2)],
      onFile: (i) => i === 1 && (world.loggedOut = true),
      onPause,
    });
    expect(await kinds(sent)).toEqual(['done', 'done']);
    expect(onPause).toHaveBeenCalledOnce();
  });

  it('stops at once: the file being saved is cancelled, the rest are not read', async () => {
    moodle({ files: { 1: ['a.pdf'], 2: ['b.pdf'], 3: ['c.pdf'] } });
    ends = ['complete', 'in_progress'];
    const stop = new AbortController();
    const sent = run({ files: [file(1), file(2), file(3)], stop: stop.signal });
    await vi.waitFor(() => expect(saved).toHaveLength(2));
    stop.abort();
    expect(await kinds(sent)).toEqual(['done', 'stopped', 'stopped']);
    expect(cancelled).toEqual([2]);
    expect(saved).toHaveLength(2);
  });
});
