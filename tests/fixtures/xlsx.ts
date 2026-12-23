/** Small invented .xlsx files for the tests of lib/yedion/score.ts. */
import { deflateRawSync } from 'node:zlib';

export function zip(parts: Record<string, string>, method = 8): Uint8Array<ArrayBuffer> {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [path, content] of Object.entries(parts)) {
    const name = Buffer.from(path);
    const data = method ? deflateRawSync(content) : Buffer.from(content);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(method, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    locals.push(local, name, data);
    central.push(entry, name);
    offset += 30 + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(parts).length, 10);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, ...central, end]));
}

export type Cell = string | number | undefined;

/** `inline` writes texts in the cells, otherwise they are shared strings. */
export function sheet(rows: Cell[][], { inline = false, method = 8 } = {}) {
  const strings: string[] = [];
  const xml = rows.map((row, y) => {
    const cells = row.map((value, x) => {
      if (value === undefined) return '';
      const r = `r="${'ABCDEFGH'[x]}${y + 1}"`;
      if (typeof value === 'number') return `<c ${r}><v>${value}</v></c>`;
      if (inline) return `<c ${r} t="inlineStr"><is><t>${value}</t></is></c>`;
      return `<c ${r} t="s"><v>${strings.push(value) - 1}</v></c>`;
    });
    return `<row r="${y + 1}">${cells.join('')}</row>`;
  });
  const parts: Record<string, string> = {
    'xl/worksheets/sheet1.xml': `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${xml.join('')}</sheetData></worksheet>`,
  };
  if (!inline) {
    const items = strings.map((s) => `<si><t>${s}</t></si>`).join('');
    parts['xl/sharedStrings.xml'] = `<sst>${items}</sst>`;
  }
  return zip(parts, method);
}
