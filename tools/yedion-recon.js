// Recon script for the college information system (Yedion). It describes the STRUCTURE of the page
// that is open (programs, menu, forms, table headers, repeated blocks and links), then visits the
// menu pages that are safe to read and describes them too. Then it downloads that as a JSON file
// (git-ignored).
//
// How to use: log in, open the home page, paste this whole script into the DevTools console and
// press Enter. It lists the pages it wants to open and asks first. It takes about 1.5 minutes.
// Reload the page when it is done.
//
// Visits: at most 25 menu entries about grades, timetable, calendar, exams, messages and study plan,
// one every 5 seconds, with the same request the menu itself sends. On up to five of them (grade
// list, grade average, timetable list, timetable board, exams and submissions) it also runs the
// page's own display query once, with the default choices, and describes the result. It never opens
// entries about registration, payments, requests, approvals, forms, surveys, changes or logout,
// never follows links, submits no other form and runs no scripts from what it gets back.
// To stop: type  stopRecon = true  in the console. It also stops by itself on a logout, a block page
// or any error, and saves what it has.
// Private data: table cells, field values, cookies and unusual ARGUMENTS are not saved. Titles,
// labels, menu entries and the home page's headings and table headers ARE saved, and so are headings
// and headers of other pages that look like column names, so look through a file before you share it.
(async () => {
  // Every saved text goes through here. Long digit runs can be an ID number.
  const mask = (s) => String(s ?? '').replace(/\d{5,}/g, '#####');
  const clean = (s) => mask(s).replace(/\s+/g, ' ').trim().slice(0, 80);
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  const unique = (list) => [...new Set(list.filter(Boolean))];
  const attr = (el, name) => el.getAttribute(name) ?? '';
  function url(value, base = document.baseURI) {
    try {
      const u = new URL(value, base);
      return u.protocol.startsWith('http') ? u : null;
    } catch {
      return null;
    }
  }
  const address = (u) => mask(u.origin + u.pathname);

  // The visible text of a clickable element, unless it could be table data.
  function label(el) {
    if (el.matches('input')) return /^(button|submit|reset)$/.test(el.type) ? clean(el.value) : '';
    if (el.matches('table, tbody, tr, td, form, select, textarea')) return '';
    if (el.querySelector('table, td, input, select, textarea')) return '';
    if (el.closest('td, th')) return '';
    const text = clean(el.textContent);
    return /\p{L}/u.test(text) ? text : ''; // a bare number can be a grade or a sum
  }

  // "-N123456789,-AH" becomes "-N(9),-A(1)".
  const pattern = (args) =>
    args
      .split(',')
      .map((token) => {
        const typed = token.match(/^-([NA])(.*)$/is);
        if (typed) return `-${typed[1]}(${typed[2].length})`;
        return /^R\d+C\d+$/.test(token) ? mask(token) : `?(${token.length})`;
      })
      .join(',');

  const DATE = String.raw`\d{1,2}(?<sep>[/.-])\d{1,2}\k<sep>(\d{4}|\d{2})`;
  const TIME = String.raw`\d{1,2}:\d{2}(:\d{2})?`;
  const KINDS = [
    ['percent', /^-?\d+(\.\d+)?\s*%$/],
    ['number', /^-?\d[\d,]*(\.\d+)?$/],
    ['date', new RegExp(`^${DATE}$`)],
    ['time', new RegExp(`^${TIME}$`)],
    ['datetime', new RegExp(`^${DATE}\\s*,?\\s*${TIME}$`)],
    ['timerange', new RegExp(`^(${DATE}\\s*,?\\s*)?${TIME}\\s*[-–]\\s*${TIME}$`)],
  ];
  function kind(value) {
    const text = value.trim();
    if (!text) return 'empty';
    return KINDS.find(([, re]) => re.test(text))?.[0] ?? 'text';
  }

  // Final letters are folded so that "ציון" + "ים" matches "ציונים".
  const fold = (s) => s.replace(/[ךםןףץ]/g, (c) => 'כמנפצ'['ךםןףץ'.indexOf(c)]);
  const HEADER_WORDS = fold(
    'תאריך|שעה|יום|כותרת|כיתה|חדר|בניין|ציון|קורס|מקצוע|שם|מרצה|סמסטר|שנה|מועד|נ"ז|נקודות|סוג|סטטוס|מצב|קוד|קבוצה|ממוצע|הערות|משקל|אחוז|נושא|שולח|' +
      'שעות|כיתות|ש"ס|היקף|חובה|עבודה|בחינה|מבחן|סופי|תוצאה|מטלה|דרישה|התחלה|סיום|מיקום|טלפון',
  );
  const HEADER_WORD = new RegExp(`^[הבלו]?(${HEADER_WORDS})(ימ|ות|י)?$`);

  // A column header is saved as it is. Anything that could be a cell value becomes "text(12)".
  // Also used for the headings and captions of fetched pages, which can hold a name or a course.
  function headerText(value) {
    const text = String(value ?? '').replace(/\s+/g, ' ').trim();
    if (!text) return '';
    const words = text.split(/[^\p{L}"״]+/u).filter(Boolean);
    const hits = words.filter((w) => HEADER_WORD.test(fold(w.replace('״', '"')))).length;
    // Three words need two header words: "מבוא לשיטות ציון" is a course, not a header.
    const header =
      text.length <= 30 &&
      !/\p{Nd}/u.test(text) &&
      words.length <= 3 &&
      hits >= (words.length > 2 ? 2 : 1);
    return header ? text : `text(${text.length})`;
  }

  const signature = (el) => [el.tagName.toLowerCase(), ...[...el.classList].sort()].join('.');

  // Groups of 3 or more alike siblings outside tables and menus: tables built from divs.
  function repeatedGroups(doc) {
    const found = [];
    for (const el of all('body, body *', doc)) {
      if (el.closest('table, select, svg, .menu1-item')) continue;
      if (el.closest('nav, header, footer')?.querySelector('.menu1-item')) continue;
      const groups = new Map();
      for (const child of el.children) {
        if (child.matches('script, style, br, .menu1-item') || child.querySelector('.menu1-item'))
          continue;
        const key = signature(child);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(child);
      }
      let depth = 0;
      for (let p = el; p; p = p.parentElement) depth++;
      for (const [child, rows] of groups)
        if (rows.length >= 3 && rows.some((r) => r.children.length || r.textContent.trim()))
          found.push({ el, child, rows, depth });
    }
    return found.sort((a, b) => a.depth - b.depth); // outermost first
  }

  function describeBlock({ el, child, rows }) {
    const cells = [];
    for (const row of rows.slice(0, 10))
      [...row.children].forEach((c, i) => {
        const cell = (cells[i] ??= { element: clean(signature(c)), kinds: new Set() });
        cell.kinds.add(kind(c.textContent));
        const name = ['data-label', 'data-title', 'aria-label'].map((n) => attr(c, n)).find(Boolean);
        if (name) cell.label ??= headerText(name);
      });
    const headerRow = (row) => [...(row?.children ?? [])].map((c) => headerText(c.textContent));
    const known = (list) => list.some((t) => t && !t.startsWith('text('));
    const first = headerRow(el.firstElementChild);
    const before = headerRow(el.previousElementSibling);
    return {
      container: clean(signature(el)),
      child: clean(child),
      count: rows.length,
      cells: Array.from(cells, (c) => ({ ...c, kinds: [...c.kinds] })),
      headers: known(first) || !known(before) ? first : before,
    };
  }

  function fieldLabel(field) {
    const found = field.labels?.[0];
    if (!found || found.closest('td')) return undefined;
    const copy = found.cloneNode(true);
    for (const control of all('input, select, textarea, button', copy)) control.remove();
    return clean(copy.textContent) || undefined;
  }

  // isResult: the page a query returned, where even real table headers can hold data.
  function describe(doc, isResult) {
    const title = doc === document ? clean : headerText; // headings and captions
    const groups = repeatedGroups(doc);
    const rowElements = new Set(groups.flatMap((g) => g.rows));
    // Inside a repeated block a label can be row data, so only menu entries keep theirs.
    function safeLabel(el) {
      if (el.dataset.progname === 'MenuCall') return label(el);
      for (let p = el; p; p = p.parentElement) if (rowElements.has(p)) return '';
      return label(el);
    }

    // Tables that hold no other table.
    const tables = new Map();
    for (const table of all('table', doc)) {
      if (table.querySelector('table')) continue;
      let cells = all('thead th, thead td, th[scope="col"]', table);
      if (!cells.length) {
        const first = [...(table.rows[0]?.cells ?? [])];
        if (first.every((c) => c.tagName === 'TH')) cells = first;
      }
      const body = [...table.rows].filter(
        (row) =>
          !row.closest('thead, tfoot') && ![...row.cells].every((c) => c.tagName === 'TH'),
      );
      const headers = cells.map((c) => (isResult ? headerText : clean)(c.textContent));
      tables.set(table, { headers, body });
    }

    const programs = new Map();
    function addProgram(rawName, args, source, labels) {
      const name = clean(rawName);
      if (!name) return;
      const p = programs.get(name) ?? { name, labels: [], args: [], count: 0, sources: [] };
      programs.set(name, p);
      p.count++;
      p.labels = unique([...p.labels, ...labels]).slice(0, 5);
      p.args = unique([...p.args, args && pattern(args)]).slice(0, 3);
      p.sources = unique([...p.sources, source]);
    }

    for (const el of all('[data-progname]', doc))
      addProgram(attr(el, 'data-progname'), attr(el, 'data-arguments'), 'data', [safeLabel(el)]);

    const links = new Map();
    for (const a of all('a[href]', doc)) {
      const u = url(attr(a, 'href'), doc.baseURI);
      if (!u) continue;
      const params = [...u.searchParams];
      const param = (wanted) => params.find(([k]) => k.toLowerCase() === wanted)?.[1];
      if (/\/fireflyweb\.aspx$/i.test(u.pathname) && param('prgname')) {
        addProgram(param('prgname'), param('arguments') ?? '', 'link', [safeLabel(a)]);
        continue;
      }
      const link = links.get(address(u)) ?? { url: address(u), label: '', params: [] };
      links.set(link.url, link);
      link.label ||= safeLabel(a);
      link.params = unique([...link.params, ...params.map(([k]) => clean(k))]);
    }

    const forms = all('form', doc).map((form) => {
      const fields = all('input, select, textarea, button', form);
      const hidden = (wanted) =>
        fields.find((f) => f.type === 'hidden' && attr(f, 'name').toLowerCase() === wanted)?.value;
      const program = hidden('prgname');
      if (program) {
        const buttons = all('button, input[type="submit"], input[type="button"]', form);
        addProgram(program, hidden('arguments') ?? '', 'form', buttons.map(safeLabel));
      }
      // getAttribute: an input called "action" or "method" hides the form property of that name.
      const action = url(attr(form, 'action'), doc.baseURI);
      return {
        action: action && mask(action.pathname),
        method: clean(attr(form, 'method') || 'get'),
        fields: fields.map((f) => ({
          name: clean(attr(f, 'name')),
          type: f.type,
          tag: f.tagName.toLowerCase(),
          options: f.tagName === 'SELECT' ? f.options.length : undefined,
          label: fieldLabel(f),
        })),
      };
    });

    // One block per kind of container and child, so the insides of rows don't use up the limit.
    const seen = new Set();
    const blocks = groups.filter((g) => {
      const key = `${signature(g.el)} ${g.child}`;
      return !seen.has(key) && seen.add(key);
    });

    return {
      title: clean(doc.title),
      headings: unique(all('h1, h2, h3', doc).map((h) => title(h.textContent))).slice(0, 30),
      programs: [...programs.values()],
      forms,
      tables: [...tables].map(([table, { headers, body }]) => {
        const columns = [];
        for (const row of body.slice(0, 10))
          [...row.cells].forEach((cell, i) =>
            (columns[i] ??= new Set()).add(kind(cell.textContent)),
          );
        return {
          id: clean(attr(table, 'id')),
          className: clean(attr(table, 'class')),
          caption: title(table.caption?.textContent),
          rows: body.length,
          headers,
          columnKinds: Array.from(columns, (set) => [...(set ?? [])]),
        };
      }),
      blocks: blocks.slice(0, 30).map(describeBlock),
      links: [...links.values()],
      scripts: unique(
        all('script[src]', doc).map((s) => mask(url(attr(s, 'src'), doc.baseURI)?.pathname ?? '')),
      ),
      iframes: all('iframe[src]', doc)
        .map((f) => url(attr(f, 'src'), doc.baseURI))
        .filter(Boolean)
        .map(address),
    };
  }

  // Menu entries of the open page. Only the ones that pass all checks are visited.
  const ALLOW =
    /ציון|ציונים|ממוצע|מערכת שעות|יומן|לוח|בחינ|מבחנ|מועד|הודעות|גיליון|תוכנית לימוד|תכנית לימוד/;
  const DENY =
    /רישום|הרשמ|נרשמ|להירשם|תשלו|שכר|חוב|מלג|סיוע|פניי?ה|פניות|אישור|בקש|ערעור|הגש|הזמנ|עדכון|שינוי|ביטול|מחיק|הוספ|טופס|טפסים|שאלון|סקר|משוב|הצהר|חתימ|החלפ|בחירת|שיבוץ|התאמ|הפק|הורד|סיסמ|יציאה|ניתוק|מחבר|המתנה|סדנא|דיקאנט/;
  // A viewing page whose name holds a denied word.
  const EXAMS = 'תוכנית בחינות והגשות';
  const QUERY_LABELS = [
    'רשימת ציונים',
    'ציון ממוצע',
    'רשימת מערכת שעות',
    'לוח מערכת שעות',
    EXAMS,
  ];
  const QUERY_PROGRAMS = ['StudentQueryExecution', 'GetAvr'];
  const entries = new Map(); // raw arguments -> entry
  for (const el of all('[data-progname="MenuCall"]')) {
    const args = attr(el, 'data-arguments');
    const title = el.closest('.menu1-item')?.querySelector('.menu1-title');
    const group = clean(title?.textContent).replace(/\s*▾$/, '');
    const name = label(el);
    const target = attr(el, 'data-target');
    const safe = args.split(',').every((t) => /^-[NA][A-Za-z0-9]{0,3}$/.test(t));
    const denied =
      (name !== EXAMS && DENY.test(el.textContent)) || DENY.test(title?.textContent ?? '');
    const skipped = denied
      ? 'denied word'
      : /^payments$/i.test(target)
        ? 'payments'
        : !safe
          ? 'unsafe arguments'
          : !ALLOW.test(name)
            ? 'not in the allow list'
            : undefined;
    // Of two entries with the same arguments, a refusal wins, then an allowed one.
    const rank = denied || skipped === 'payments' ? 2 : skipped ? 0 : 1;
    if (entries.get(args)?.rank >= rank) continue;
    entries.set(args, {
      rank,
      raw: args,
      menu: {
        group,
        label: name,
        args: safe ? args : pattern(args),
        target: clean(target),
        visited: false,
        skipped,
      },
    });
  }

  const allowed = [...entries.values()].filter((e) => !e.menu.skipped);
  const queue = allowed.slice(0, 25);
  for (const e of allowed.slice(25)) e.menu.skipped = 'over the limit of 25 pages';

  const out = {
    ranAt: new Date().toISOString(),
    path: mask(location.pathname),
    ...describe(document),
    usesJqueryDataTables: !!window.jQuery?.fn?.dataTable,
    menu: [...entries.values()].map((e) => e.menu),
  };

  // Why a response must end the crawl, or how to describe it. Reasons never hold page text.
  async function visit(target, body, isResult) {
    const res = await fetch(target, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
      body,
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return { stop: `HTTP status ${res.status}` };
    if (new URL(res.url).origin !== location.origin) return { stop: 'sent to another site' };
    const charset = res.headers.get('content-type')?.match(/charset=([\w-]+)/i)?.[1];
    const html = new TextDecoder(charset ?? document.characterSet).decode(await res.arrayBuffer());
    const doc = new DOMParser().parseFromString(html, 'text/html'); // inert: nothing runs or loads
    const loggedOut = all('input', doc).some(
      (i) => attr(i, 'name').toUpperCase() === 'PRGNAME' && i.value === 'LoginValidation',
    );
    if (loggedOut) return { stop: 'login page' };
    if (html.includes('_Incapsula_Resource') && !doc.querySelector('[data-progname], form'))
      return { stop: 'block page' };
    const page = describe(doc, isResult);
    const submits = all('script', doc).some((s) => s.textContent.includes('.submit()'));
    const content = doc.body.cloneNode(true);
    for (const hidden of all('script, style, noscript', content)) hidden.remove();
    if (submits && page.forms.length && content.textContent.replace(/\s+/g, ' ').trim().length < 200)
      page.autoSubmit = true;
    return { page, doc };
  }

  // The display query of a fetched page, sent the way the site's own button does. The body holds the
  // ID number and token: it goes back to this site only, and is never logged or saved.
  function queryOf(doc) {
    const found = [];
    for (const form of all('form', doc)) {
      const button = all('button[data-progname]', form).find((b) =>
        QUERY_PROGRAMS.includes(attr(b, 'data-progname')),
      );
      const hidden = all('input[type="hidden"][name="prgname" i]', form)[0]?.value;
      if (button || QUERY_PROGRAMS.includes(hidden)) found.push({ form, button });
    }
    if (found.length !== 1) return null;
    const [{ form, button }] = found;
    const action = url(attr(form, 'action'), doc.baseURI);
    if (action?.origin !== location.origin || !/\/fireflyweb\.aspx$/i.test(action.pathname))
      return null;
    // shortcut: always sent as UTF-8; encode in the page's charset if a field ever holds Hebrew.
    const body = new URLSearchParams(new FormData(form));
    for (const [name, data] of [
      ['PRGNAME', 'data-progname'],
      ['ARGUMENTS', 'data-arguments'],
    ]) {
      const value = button?.getAttribute(data);
      if (value != null)
        body.set([...body.keys()].find((k) => k.toUpperCase() === name) ?? name, value);
    }
    return { target: action.href, body };
  }

  // Waits before a request and makes it. Every reason to stop comes back as { stop }.
  async function request(target, body, isResult) {
    if (!window.stopRecon) await new Promise((resolve) => setTimeout(resolve, 5000));
    if (window.stopRecon) return { stop: 'stopped by user' };
    try {
      return await visit(target, body, isResult);
    } catch {
      return { stop: 'network or script error' };
    }
  }

  const pages = [];
  const list = queue
    .map((e) => {
      const query = QUERY_LABELS.includes(e.menu.label) ? ' (+ run its query)' : '';
      return `- ${e.menu.group} / ${e.menu.label}${query}`;
    })
    .join('\n');
  const agreed =
    queue.length > 0 &&
    confirm(
      `These ${queue.length} pages will be opened, and nothing else:\n\n${list}\n\n` +
        'The queries only display data.',
    );
  if (agreed) {
    window.stopRecon = false;
    console.log('To stop, type:  stopRecon = true');
    for (const [i, { raw, menu }] of queue.entries()) {
      console.log(`${i + 1}/${queue.length} ${menu.label}`);
      const params = new URLSearchParams({ prgname: 'MenuCall', arguments: raw });
      const { stop, page, doc } = await request('fireflyweb.aspx', params);
      if (stop) {
        out.stopped = stop;
        break;
      }
      menu.visited = true;
      const entry = { group: menu.group, label: menu.label, args: menu.args, ...page };
      pages.push(entry);
      if (!QUERY_LABELS.includes(menu.label)) continue;
      const query = queryOf(doc);
      if (!query) {
        entry.queryNote = 'no known query form';
        continue;
      }
      const answer = await request(query.target, query.body, true);
      if (answer.stop) {
        entry.queryNote = 'the run stopped at this query';
        out.stopped = answer.stop;
        break;
      }
      entry.result = answer.page;
    }
    out.pages = pages;
  }
  for (const e of queue)
    if (!e.menu.visited) e.menu.skipped = agreed ? 'not reached' : 'cancelled';

  const d = new Date();
  const time = [d.getHours(), d.getMinutes(), d.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join('');
  const program = document.querySelector('form input[type="hidden"][name="prgname" i]')?.value;
  const part = pages.length ? 'all' : clean(program).replace(/[^A-Za-z0-9_-]/g, '') || 'page';
  const file = `yedion-recon-${part}-${time}.json`;
  const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
  const a = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(blob),
    download: file,
  });
  a.click(); // our own link, never added to the page
  console.log(
    `✅ ${out.menu.length} menu entries, ${pages.length} pages visited. ` +
      `${out.stopped ? `Stopped: ${out.stopped}. ` : ''}File: ${file}. Reload the page now.`,
  );
})();
