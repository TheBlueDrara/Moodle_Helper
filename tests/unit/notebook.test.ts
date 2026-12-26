import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
  readFolder,
  safeName,
  shownName,
  uniquePaths,
  type Download,
} from '../../lib/notebook/download';
import { zip } from '../../lib/zip';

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
  /** A folder's page, by the module's ID; without one it redirects. */
  folders?: Record<string, string>;
  loggedOut?: boolean;
}

function moodle(world: World) {
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === `${BASE}/my/`) return answer(url, world.loggedOut ? 'login' : '"userId":7');
    const { pathname, searchParams } = new URL(url);
    if (pathname === '/mod/folder/view.php') {
      const page = world.loggedOut ? undefined : world.folders?.[searchParams.get('id')!];
      if (page !== undefined) return answer(url, page);
      return Object.defineProperty(answer(url, ''), 'type', { value: 'opaqueredirect' });
    }
    if (world.loggedOut) throw new TypeError('redirected to another origin');
    if (pathname.startsWith('/pluginfile.php/')) {
      const name = decodeURIComponent(pathname.split('/').at(-1)!);
      if (name === 'broken.pdf') return new Response('', { status: 500 });
      return answer(url, name, {
        'Content-Type': name.endsWith('.html') ? 'text/html' : 'application/pdf',
      });
    }
    const id = searchParams.get('id')!;
    const [name, type = 'application/pdf', headers] = world.files[id]!;
    if (name === 'broken.pdf') return new Response('', { status: 500 });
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
const folder = (id: number, name = `d${id}`) => ({
  url: `${BASE}/mod/folder/view.php?id=${id}`,
  name,
  folder: true,
});
const content = (path: string) => `${BASE}/pluginfile.php/5/mod_folder/content/2/${path}`;
const folderPage = (...hrefs: string[]) =>
  `<div id="folder_tree0" class="filemanager"><ul>${hrefs
    .map((href) => `<li><a href="${href}">shown text</a></li>`)
    .join('')}</ul></div>`;

function run(more: Partial<Download> = {}) {
  return download({
    baseUrl: BASE,
    items: [file(1)],
    mode: 'loose',
    course: 'course',
    fallback: 'file',
    stop: new AbortController().signal,
    onFolder() {},
    onFile() {},
    onZip() {},
    onPause: async () => false,
    ...more,
  });
}
const kinds = async (results: ReturnType<typeof run>) => {
  const done = await results;
  return done === 'busy' ? done : done.rows.map((r) => r.result.kind);
};
const outcome = async (results: ReturnType<typeof run>) => {
  const done = await results;
  if (done === 'busy') throw new Error('busy');
  return done;
};

describe('names', () => {
  it('keeps the ending after its number, on the screen only', () => {
    expect(shownName('מצגת 1.pdf')).toBe('מצגת \u200e1.pdf');
    expect(shownName('קורס 12.ZIP')).toBe('קורס \u200e12.ZIP');
    expect(shownName('מצגת.pdf')).toBe('מצגת.pdf');
    expect(shownName('שבוע 1')).toBe('שבוע 1');
  });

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
    expect(await read()).toMatchObject({ ending: 'pdf', notebook: undefined });
    moodle({ files: { 1: ['a.xlsx', 'application/pdf'] } });
    expect(await read()).toMatchObject({ ending: 'xlsx', notebook: { type: 'XLSX' } });
  });

  it('reads a web page file, and refuses another address', async () => {
    moodle({ files: { 1: ['a.html', 'text/html; charset=utf-8'] } });
    expect(await read()).toMatchObject({ ending: 'html', notebook: { type: 'HTML' } });
    vi.stubGlobal('fetch', async (url: string) =>
      url.endsWith('/my/') ? answer(url, '"userId":7') : answer(`${BASE}/course/a.pdf`, 'x'),
    );
    expect(await read()).toEqual({ kind: 'page' });
  });

  it('marks a file that is too big by its real size, and one without an ending', async () => {
    vi.stubGlobal('fetch', async () => {
      const response = answer(`${BASE}/pluginfile.php/1/a.pdf`, 'x');
      response.blob = async () => ({ size: MAX_BYTES + 1 }) as Blob;
      return response;
    });
    expect(await read()).toMatchObject({ ending: 'pdf', notebook: { kind: 'big' } });
    moodle({ files: { 1: ['README', 'application/pdf'] } });
    expect(await read()).toMatchObject({ ending: '', notebook: { kind: 'type', type: '' } });
    expect(fileName('קרא אותי', '', 'f')).toBe('קרא אותי');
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
    const done = await outcome(run({ items: [file(1), file(2), file(3)] }));
    expect(done.rows.map((r) => r.result)).toEqual([
      { kind: 'done', id: 1 },
      { kind: 'save' },
      { kind: 'done', id: 3, unfit: { kind: 'type', type: 'XLSX' } },
    ]);
    expect(saved.map((d) => d.filename)).toEqual([
      'Moodle Helper/course/f1.pdf',
      'Moodle Helper/course/f2.pdf',
      'Moodle Helper/course/f3.xlsx',
    ]);
  });

  it('has no note on a failed save, a ZIP or a single file', async () => {
    moodle({ files: { 1: ['c.xlsx'] } });
    ends = ['interrupted'];
    expect((await outcome(run())).rows[0]!.result).toEqual({ kind: 'save' });
    for (const mode of ['zip', 'single'] as const) {
      const [row] = (await outcome(run({ mode }))).rows;
      expect(row!.result).toEqual({ kind: 'done', id: expect.any(Number) });
    }
  });

  it('pauses when the login is gone, and goes on with the rest', async () => {
    const world: World = { files: { 1: ['a.pdf'], 2: ['b.pdf'] } };
    moodle(world);
    const onPause = vi.fn(async () => {
      world.loggedOut = false;
      return true;
    });
    const sent = run({
      items: [file(1), file(2)],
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
    const sent = run({ items: [file(1), file(2), file(3)], stop: stop.signal });
    await vi.waitFor(() => expect(saved).toHaveLength(2));
    stop.abort();
    expect(await kinds(sent)).toEqual(['done', 'stopped', 'stopped']);
    expect(cancelled).toEqual([2]);
    expect(saved).toHaveLength(2);
  });
});

describe('a folder', () => {
  const read = () => readFolder(BASE, folder(9).url, new AbortController().signal, 'file');

  it('takes its files from the addresses only, with the folders inside', async () => {
    moodle({
      files: {},
      folders: {
        9: folderPage(
          `${content('%D7%90.pdf')}?forcedownload=1`,
          `${content('%D7%90.pdf')}?forcedownload=1`,
          content('%D7%A9%D7%91%D7%95%D7%A2%201/data.xlsx'),
          content('sub/bad%E0%A4%A.txt'),
          content('..%2F..%2Fevil.exe'),
          content('a%2Fb/CON'),
          content('..%20/x'),
          'https://evil.test/pluginfile.php/5/mod_folder/content/2/foreign.pdf',
          `${BASE}/pluginfile.php/5/mod_resource/content/2/other.pdf`,
          `${BASE}/mod/folder/download_folder.php?id=9`,
        ),
      },
    });
    const found = await read();
    expect('files' in found && found.files.map((f) => f.path.join('/'))).toEqual([
      'א.pdf',
      'שבוע 1/data.xlsx',
      'sub/bad%E0%A4%A.txt',
      '-..-evil.exe',
      'a-b/_CON',
      'file/x',
    ]);
  });

  it('is empty without links, and unreadable when it is no folder page', async () => {
    moodle({ files: {}, folders: { 9: folderPage() } });
    expect(await read()).toEqual({ files: [] });
    moodle({ files: {}, folders: { 9: '<p>x</p>' } });
    expect(await read()).toEqual({ kind: 'folder' });
    // A redirect while logged in: a folder shown on the course page.
    moodle({ files: {} });
    expect(await read()).toEqual({ kind: 'folder' });
    moodle({ files: {}, loggedOut: true });
    expect(await read()).toEqual({ kind: 'login' });
  });

  it('pauses when the login is gone while it is read', async () => {
    const world: World = {
      files: {},
      folders: { 9: folderPage(content('a.pdf')) },
      loggedOut: true,
    };
    moodle(world);
    const onPause = vi.fn(async () => {
      world.loggedOut = false;
      return true;
    });
    expect(await kinds(run({ items: [folder(9)], onPause }))).toEqual(['done']);
    expect(onPause).toHaveBeenCalledOnce();
    // Not going on: everything is left as stopped.
    world.loggedOut = true;
    expect(await kinds(run({ items: [folder(9), file(1)] }))).toEqual(['stopped', 'stopped']);
  });

  it('gives loose files flat, under its name, and notes what NotebookLM does not take', async () => {
    moodle({
      files: {},
      folders: { 9: folderPage(content('in/a.pdf'), content('b.html')), 8: folderPage() },
    });
    const done = await outcome(run({ items: [folder(9, 'תרגול'), folder(8, 'ריקה')] }));
    expect(done.rows.map((r) => [r.name, r.result.kind])).toEqual([
      ['תרגול – a.pdf', 'done'],
      ['תרגול – b.html', 'done'],
    ]);
    expect(done.rows[1]!.result).toMatchObject({ unfit: { kind: 'type', type: 'HTML' } });
    expect(done.empty).toEqual(['ריקה']);
    expect(saved.map((d) => d.filename)).toEqual([
      'Moodle Helper/course/תרגול – a.pdf',
      'Moodle Helper/course/תרגול – b.html',
    ]);
  });
});

/** Python's own reader: names, contents, and every CRC. */
async function unzip(file: Blob): Promise<[string, string][]> {
  const dir = mkdtempSync(join(tmpdir(), 'zip-'));
  writeFileSync(join(dir, 'a.zip'), Buffer.from(await file.arrayBuffer()));
  const code =
    'import json,sys,zipfile\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nprint(json.dumps([[i.filename,z.read(i).decode()] for i in z.infolist()]))';
  const out = execFileSync('python3', ['-I', '-c', code, join(dir, 'a.zip')], { encoding: 'utf8' });
  rmSync(dir, { recursive: true });
  return JSON.parse(out);
}

describe('one ZIP', () => {
  it('is read back by another program', async () => {
    const entries = [
      { path: 'מצגת 1.pdf', blob: new Blob(['שקפים']) },
      { path: 'תרגול/שבוע 1/data.csv', blob: new Blob(['a,b\n'.repeat(100_000)]) },
      { path: 'empty', blob: new Blob([]) },
    ];
    const made = await zip(entries);
    expect(made.left).toEqual([]);
    expect(await unzip(made.file)).toEqual([
      ['מצגת 1.pdf', 'שקפים'],
      ['תרגול/שבוע 1/data.csv', 'a,b\n'.repeat(100_000)],
      ['empty', ''],
    ]);
  });

  it('says what does not fit in 4 GB, and takes what does', async () => {
    const huge = { size: 0xffffffff - 50 } as Blob;
    const made = await zip([
      { path: 'a', blob: huge },
      { path: 'b', blob: new Blob(['x']) },
    ]);
    expect(made.left).toEqual([0]);
    expect(await unzip(made.file)).toEqual([['b', 'x']]);
  });

  it('never gives two entries one path', () => {
    expect(uniquePaths(['a.pdf', 'A.pdf', 'a.pdf', 'x/a.pdf', 'x', 'y', 'Y'])).toEqual([
      'a.pdf',
      'A (2).pdf',
      'a (3).pdf',
      'x/a.pdf',
      'x (2)',
      'y',
      'Y (2)',
    ]);
  });

  it('holds files and folders, leaves out what failed, and is saved once', async () => {
    moodle({
      files: { 1: ['a.xlsx'], 2: ['a.xlsx'], 3: ['broken.pdf'] },
      folders: { 9: folderPage(content('in/a.pdf'), content('b.html'), content('broken.pdf')) },
    });
    let made: Blob | undefined;
    const create = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      made = blob as Blob;
      return 'blob:x';
    });
    const done = await outcome(
      run({
        mode: 'zip',
        items: [file(1, 'data'), file(2, 'data'), file(3, 'gone'), folder(9, 'תרגול')],
      }),
    );
    create.mockRestore();
    expect(done.rows.map((r) => [r.name, r.item, r.result.kind])).toEqual([
      ['data', 0, 'done'],
      ['data', 1, 'done'],
      ['gone', 2, 'download'],
      ['תרגול – a.pdf', 3, 'done'],
      ['תרגול – b.html', 3, 'done'],
      ['תרגול – broken.pdf', 3, 'download'],
    ]);
    expect(done.saved).toBe('course.zip');
    expect(saved.map((d) => d.filename)).toEqual(['Moodle Helper/course.zip']);
    expect((await unzip(made!)).map(([path]) => path)).toEqual([
      'data.xlsx',
      'data (2).xlsx',
      'תרגול/in/a.pdf',
      'תרגול/b.html',
    ]);
  });

  it('saves nothing when stopped, or when nothing came', async () => {
    moodle({ files: { 1: ['a.pdf'], 2: ['b.pdf'], 3: ['broken.pdf'] } });
    const stop = new AbortController();
    const stopped = run({
      mode: 'zip',
      items: [file(1), file(2)],
      stop: stop.signal,
      onFile: (i) => i === 1 && stop.abort(),
    });
    expect(await kinds(stopped)).toEqual(['stopped', 'stopped']);
    expect(await kinds(run({ mode: 'zip', items: [file(3)] }))).toEqual(['download']);
    expect(saved).toEqual([]);
  });

  it('that Chrome did not save says so for every file', async () => {
    moodle({ files: { 1: ['a.pdf'], 2: ['b.pdf'] } });
    ends = ['interrupted'];
    expect(await kinds(run({ mode: 'zip', items: [file(1), file(2)] }))).toEqual(['save', 'save']);
  });
});

describe('a single file', () => {
  it('is saved as it is, whatever its type', async () => {
    moodle({ files: { 1: ['a.xlsx'] } });
    const done = await outcome(run({ mode: 'single' }));
    expect(done.saved).toBe('f1.xlsx');
  });
});
