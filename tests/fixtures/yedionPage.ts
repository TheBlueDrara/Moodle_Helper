/** An invented copy of the tests page's structure, for unit and browser tests. */
export const HEADERS = [
  'נושא',
  'שם מרצה',
  'סוג מקצוע',
  'מועד',
  'תאריך אחרון לערעור',
  'הציון',
  'שאלון ופתרון לבחינה',
  'מחברת בחינה',
  'הגשת ערעור',
];

export const SECRET_ID = '000000018';
export const SECRET_TOKEN = 'fake-token-abc123';

const button = (argument: string, target = '', text = 'הצגה') =>
  `<button type="button" data-progname="NoteBooks_Open_Do" data-arguments="${argument},${SECRET_TOKEN}" data-target="${target}">${text}</button>`;

const APPEAL = button('appeal', '', 'הגשת ערעור');
const NO_APPEAL = 'טרם התקבל ציון ולכן לא ניתן להגיש ערעור';

export const ROWS = [
  [
    '900001 מבוא לדוגמאות',
    'ד``ר פלונית',
    'מבחן אמצע 1',
    'א`',
    '01/02/2027',
    '88',
    button('solution1'),
    button('notebook1', '_blank'),
    APPEAL,
  ],
  ['900002 ניתוח בדיות', 'מר אלמוני', 'מבחן סופי', 'ב`', '', 'טרם', button('solution2'), NO_APPEAL, NO_APPEAL],
];

export function yedionPage({
  headers = HEADERS,
  rows = ROWS,
  heading = 'הצגת מחברות - בחינה',
  script = '',
} = {}) {
  const cells = (row: string[]) =>
    row
      .map(
        (value, i) =>
          `<div class="InRange col"><span class="LabelIn">${headers[i]}:</span> ${value}</div>`,
      )
      .join('');
  return `<!doctype html><meta charset="utf-8"><h1>שלום ישראלה ישראלי</h1><h2>${heading}</h2>
<form method="POST" action="/yedion/fireflyweb.aspx">
<input type="hidden" name="PRGNAME"><input type="hidden" name="ARGUMENTS">
<input type="hidden" name="TZ" value="${SECRET_ID}"><input type="hidden" name="Token" value="${SECRET_TOKEN}">
<div class="PrintAsBox Table TableDefaultCenter WithSearch container ncontainer">
<div class="Th row">${headers.map((h) => `<div class="col">${h}</div>`).join('')}</div>
${rows.map((row) => `<div class="Father Tr row">${cells(row)}</div>`).join('\n')}
</div></form>${script}`;
}
