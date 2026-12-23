/**
 * A test result out of the college's Excel sheet. The sheet holds other students' answers, so only
 * the user's own result leaves this file: never log or keep rows.
 */
export interface Score {
  correct: number;
  total: number;
}

export type ScoreError = 'unreadable' | 'wrongCourse' | 'notFound' | 'duplicate';
export type ScoreResult = { ok: true; score: Score } | { ok: false; error: ScoreError };

const MAX_FILE = 5 * 1024 * 1024;
const MAX_PART = 20 * 1024 * 1024;

/** One file of a zip. Anything malformed throws. */
async function unzip(zip: Uint8Array<ArrayBuffer>, name: string): Promise<string> {
  const view = new DataView(zip.buffer);
  // The end record is last, followed only by a comment of up to 64 KB.
  let end = zip.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    if (view.getUint32(at, true) !== 0x02014b50) break;
    const nameLength = view.getUint16(at + 28, true);
    if (new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLength)) === name) {
      const method = view.getUint16(at + 10, true);
      const size = view.getUint32(at + 20, true);
      const local = view.getUint32(at + 42, true);
      if (view.getUint32(local, true) !== 0x04034b50) break;
      const start =
        local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      if (start + size > zip.length || (method !== 0 && method !== 8)) break;
      const data = zip.subarray(start, start + size);
      return method ? inflate(data) : new TextDecoder().decode(data);
    }
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  throw new Error('No such part');
}

async function inflate(data: Uint8Array<ArrayBuffer>): Promise<string> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    length += value.length;
    if (length > MAX_PART) {
      await reader.cancel();
      throw new Error('Part too large');
    }
    text += decoder.decode(value, { stream: true });
  }
}

function parseXml(xml: string): Document {
  const document = new DOMParser().parseFromString(xml, 'application/xml');
  if (document.getElementsByTagName('parsererror').length) throw new Error('Bad XML');
  return document;
}

const elements = (parent: Document | Element, tag: string) => [...parent.getElementsByTagName(tag)];

/** A string's text, which rich text splits into several parts. <rPh> is a reading aid, not text. */
const joined = (string: Element) =>
  elements(string, 't')
    .filter((t) => (t.parentNode as Element).localName !== 'rPh')
    .map((t) => t.textContent)
    .join('');

/** The first worksheet's rows: column letters to trimmed text. */
async function readRows(zip: Uint8Array<ArrayBuffer>): Promise<Map<string, string>[]> {
  const sheet = parseXml(await unzip(zip, 'xl/worksheets/sheet1.xml'));
  let shared: string[] | undefined;
  if (elements(sheet, 'c').some((c) => c.getAttribute('t') === 's')) {
    shared = elements(parseXml(await unzip(zip, 'xl/sharedStrings.xml')), 'si').map(joined);
  }
  return elements(sheet, 'row').map(
    (row) =>
      new Map(
        elements(row, 'c').map((c) => {
          const type = c.getAttribute('t');
          const value = elements(c, 'v')[0]?.textContent ?? '';
          const text =
            type === 'inlineStr' ? joined(c) : type === 's' ? shared![Number(value)] : value;
          if (text === undefined) throw new Error('No such string');
          return [/^[A-Z]*/.exec(c.getAttribute('r') ?? '')![0], text.trim()];
        }),
      ),
  );
}

const fail = (error: ScoreError): ScoreResult => ({ ok: false, error });

/** `form` is the notebook's form number, `course` a test's course text. */
export async function readScore(file: Blob, form: string, course: string): Promise<ScoreResult> {
  let rows: Map<string, string>[];
  try {
    if (file.size > MAX_FILE) return fail('unreadable');
    rows = await readRows(new Uint8Array(await file.arrayBuffer()));
  } catch {
    // The error is dropped on purpose: it could quote the sheet.
    return fail('unreadable');
  }

  const header = rows.findIndex(
    (row) =>
      row.get('A') === 'שאלון' && [...row.values()].some((v) => v.toLowerCase() === 'correct'),
  );
  if (header < 0) return fail('unreadable');
  const code = /^\s*(\d+)/.exec(course)?.[1];
  const title = rows[0]?.get('A') ?? '';
  if (code && !new RegExp(`(?<!\\d)${code}(?!\\d)`).test(title)) return fail('wrongCourse');

  const columns = [...rows[header]!];
  const total = columns.filter(([, v]) => /^qst\s*\d+$/i.test(v)).length;
  const correctColumn = columns.find(([, v]) => v.toLowerCase() === 'correct')![0];
  const own = (value = '') => /^\d+$/.test(value) && Number(value) === Number(form);
  const results = new Set(
    rows
      .slice(header + 1)
      .filter((row) => own(row.get('A')))
      .map((row) => row.get(correctColumn) ?? ''),
  );
  if (!results.size) return fail('notFound');
  if (results.size > 1) return fail('duplicate');
  const [text] = results;
  const correct = Number(text);
  if (!text || !Number.isInteger(correct) || correct < 0 || correct > total || !total) {
    return fail('unreadable');
  }
  return { ok: true, score: { correct, total } };
}

/** By a test's `key`. */
export async function readScores(): Promise<Record<string, Score>> {
  const { scores } = await browser.storage.local.get('scores');
  return (scores as Record<string, Score> | undefined) ?? {};
}

/** Undefined removes it. */
export async function saveScore(key: string, score: Score | undefined): Promise<void> {
  const scores = await readScores();
  if (score) scores[key] = score;
  else delete scores[key];
  await browser.storage.local.set({ scores });
}
