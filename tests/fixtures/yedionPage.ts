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

export const SEMESTER_HEADERS = [
  'סמסטר',
  'קוד קורס',
  'שם הקורס',
  'סוג מקצוע',
  'שם המרצה',
  'נקודות זכות',
  'ש"ס',
  'יום ושעות',
  'חדר',
  'קוד מקצוע',
  'ביה"ס/חוג',
  'אתר',
  'סילבוס',
];

/** Semester, name, kind, day and hours (the end first, as the site writes it), room. */
export type SemesterRow = [string, string, string, string, string];

export const SEMESTER_ROWS: SemesterRow[] = [
  ['א', 'מבוא לדוגמאות', 'שעור (<strong>מקוון</strong>)', 'יום ראשון 19:15 - 16:00', ''],
  ['ב', 'ניתוח בדיות', 'שעור ותרגיל (<strong>פרונטלי</strong> )', 'יום שני 11:45 - 9:00', '305ב'],
  [
    'ב',
    'תר` ניתוח בדיות *** יש חפיפה בשעות ***',
    'תרגיל (<strong>פרונטלי</strong> )',
    'יום שני 13:00 - 11:00',
    '-',
  ],
  ['ב', 'סדנה לדוגמה', 'שעור (<strong>מקוון</strong>)', 'יום שני -', ''],
  ['ב', 'פרויקט לדוגמה', 'שעור (<strong>מקוון</strong>)', '-', ''],
];

/** The timetable list's result, with the other table that the real page also has. */
export function semestersPage(rows: SemesterRow[] = SEMESTER_ROWS, headers = SEMESTER_HEADERS) {
  const row = ([semester, name, kind, when, room]: SemesterRow) => {
    const values = [semester, '999999', name, kind, 'ד``ר פלונית', '3.00', '3.00', when, room];
    values.push('99999', 'בית ספר לדוגמה - BA', 'קמפוס לדוגמה', '<button>סילבוס</button>');
    const cells = values.map(
      (value, i) =>
        `<div class="col InRange"><span class="LabelIn">${SEMESTER_HEADERS[i]} :&nbsp;</span>${value}&nbsp; </div>`,
    );
    return `<div class="row Tr Father">${cells.join('')}</div>`;
  };
  return `<!doctype html><meta charset="utf-8"><h2>רשימת מערכת שעות</h2>
<div class="Table"><div class="Th row"><div class="col">אחר</div></div></div>
<div class="PrintAsBox Table container ncontainer WithSearch">
<div class="row Th">${headers.map((h) => `<div class="col">${h} </div>`).join('')}</div>
${rows.map(row).join('')}</div>`;
}

export interface GradeCard {
  semester: string;
  /** The code and the name, as the site writes them. */
  title: string;
  kind: string;
  sitting?: string;
  grade: string;
  appealBy?: string;
}

const YEAR = 'שנה תשפ``ז סמסטר';

export const GRADE_CARDS: GradeCard[] = [
  { semester: `${YEAR} א`, title: '900001 מבוא לדוגמאות', kind: 'שעור', grade: 'טרם' },
  { semester: `${YEAR} א`, title: '900002 ניתוח בדיות', kind: 'תירגול', grade: 'טרם' },
  { semester: `${YEAR} ב`, title: '900003 סדנה לדוגמה', kind: 'שעור', grade: 'זכוי' },
];

/** The grades list: a fold per semester, a card per course row. */
export function gradesPage(cards: GradeCard[] = GRADE_CARDS) {
  const card = (c: GradeCard) => `<div class="col-md-4 Father"><div class="Box_ph card">
<h2 class="pagetitle InRange"> ${c.title} </h2>
<div class="InRange"> נקודות זכות 3.00 / שעות סמסטריאליות 3.00 / מועד ${c.sitting ?? '1'} </div>
<div class="InRange"> ${c.kind} </div><div> ד\`\`ר פלונית </div><div class="TopLeft pagetitle"></div>
<div><strong>ציון: ${c.grade} </strong></div>
<div><button class="go btn">פתיחת מחברות סריקה</button></div><div></div>
<div> תאריך אחרון לערעור: ${c.appealBy ?? ''}</div></div></div>`;
  const semesters = [...new Set(cards.map((c) => c.semester))].map(
    (semester) => `<div><details><summary><h3> ${semester} </h3></summary>
<div class="row Box_ph_wrap">${cards
      .filter((c) => c.semester === semester)
      .map(card)
      .join('')}<div class="col-md-4 Father"></div></div></details></div>`,
  );
  return `<!doctype html><meta charset="utf-8"><h2>רשימת ציונים</h2><div class="row">${semesters.join('')}</div>`;
}

/** The grades list before "run": one year and one semester are chosen. */
export const gradesForm = (all = '<option value="-1">הכל</option>') => `<h2>רשימת ציונים</h2>
<select id="R1C1" name="R1C1"><option value="2027" selected>2027</option>${all}</select>
<select id="R1C2" name="R1C2"><option value="1" selected>1</option><option value="0">שנתי</option></select>
<button name="go" value="grades-run">ביצוע</button>`;
