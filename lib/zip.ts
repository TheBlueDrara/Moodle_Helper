/**
 * A small ZIP writer: stored without compression (PDF, DOCX and PPTX are compressed already),
 * names in UTF-8, plain ZIP format without ZIP64.
 */
const MAX_BYTES = 0xffffffff;
const MAX_ENTRIES = 0xffff;

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});

/** In chunks: a big file is never whole in memory. */
async function crc32(blob: Blob): Promise<number> {
  const reader = blob.stream().getReader();
  let crc = 0xffffffff;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return (crc ^ 0xffffffff) >>> 0;
    for (let i = 0; i < value.length; i++) crc = TABLE[(crc ^ value[i]!) & 0xff]! ^ (crc >>> 8);
  }
}

/** Little-endian: each pair is a value and its size in bytes. */
function record(fields: [value: number, size: 2 | 4][]) {
  const view = new DataView(new ArrayBuffer(fields.reduce((sum, [, size]) => sum + size, 0)));
  let at = 0;
  for (const [value, size] of fields) {
    if (size === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += size;
  }
  return view.buffer;
}

export interface ZipEntry {
  /** With "/" between folders. */
  path: string;
  blob: Blob;
}

/** `left`: the places of the entries that did not fit in the format. */
export async function zip(entries: ZipEntry[], now = new Date()) {
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts: BlobPart[] = [];
  const central: BlobPart[] = [];
  const left: number[] = [];
  let offset = 0;
  let centralSize = 0;
  let count = 0;
  for (const [i, { path, blob }] of entries.entries()) {
    const name = new TextEncoder().encode(path);
    const local = 30 + name.length + blob.size;
    const listed = 46 + name.length;
    // 22 bytes end the file.
    if (count === MAX_ENTRIES || offset + local + centralSize + listed + 22 >= MAX_BYTES) {
      left.push(i);
      continue;
    }
    // Version 2.0, flag bit 11 (UTF-8), method 0, then the same fields in both records.
    const same: [number, 2 | 4][] = [
      [20, 2],
      [0x800, 2],
      [0, 2],
      [time, 2],
      [date, 2],
      [await crc32(blob), 4],
      [blob.size, 4],
      [blob.size, 4],
      [name.length, 2],
      [0, 2],
    ];
    parts.push(record([[0x04034b50, 4], ...same]), name, blob);
    central.push(
      record([[0x02014b50, 4], [20, 2], ...same, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]]),
      name,
    );
    offset += local;
    centralSize += listed;
    count++;
  }
  const end = record([
    [0x06054b50, 4],
    [0, 2],
    [0, 2],
    [count, 2],
    [count, 2],
    [centralSize, 4],
    [offset, 4],
    [0, 2],
  ]);
  return { file: new Blob([...parts, ...central, end], { type: 'application/zip' }), left };
}
