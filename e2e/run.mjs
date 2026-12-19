/**
 * End-to-end tests against the PACKAGED app (run `npm run package` first, or
 * `npm run test:e2e` which does both). Each test gets a fresh app with its own
 * temporary user-data folder; save/open dialogs are stubbed in the main process.
 *
 *   node e2e/run.mjs            run everything
 *   node e2e/run.mjs find       only tests whose name contains "find"
 */
import { _electron as electron } from 'playwright';
import fs from 'fs';
import os from 'os';
import path from 'path';
import assert from 'assert/strict';
import { execSync } from 'child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const EXE = {
  win32: path.join(ROOT, 'out', 'Scribe-win32-x64', 'Scribe.exe'),
  linux: path.join(ROOT, 'out', 'Scribe-linux-x64', 'scribe'),
  darwin: path.join(ROOT, 'out', 'Scribe-darwin-x64', 'Scribe.app', 'Contents', 'MacOS', 'Scribe'),
}[process.platform];
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'scribe-e2e-'));
const EDITOR = '[data-slate-editor]';

const launch = async (extraEnv = {}, userData) => {
  const ud = userData ?? fs.mkdtempSync(path.join(TMP, 'ud-'));
  const app = await electron.launch({
    executablePath: EXE,
    env: { ...process.env, SCRIBE_E2E: '1', SCRIBE_E2E_USER_DATA: ud, SCRIBE_E2E_NO_CLOSE_PROMPT: '1', ...extraEnv },
  });
  const win = await app.firstWindow();
  const errors = [];
  win.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  win.on('console', m => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  await win.waitForSelector(EDITOR, { timeout: 30000 });
  await win.waitForTimeout(400);
  return { app, win, errors, userData: ud };
};

const stubSaveDialog = (app, filePath) =>
  app.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: p });
  }, filePath);

const stubOpenDialog = (app, filePath) =>
  app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] });
  }, filePath);

const text = win => win.locator(EDITOR).innerText();
const blocks = win =>
  win.evaluate(sel => Array.from(document.querySelector(sel).children).map(el => ({ tag: el.tagName, text: el.innerText, style: el.getAttribute('style') ?? '' })), EDITOR);
const clickRibbonTab = (win, name) => win.getByRole('tab', { name }).click();
const pressButton = (win, label) => win.locator(`button[aria-label="${label}"]`).first().dispatchEvent('mousedown', { button: 0 });
const waitFor = async (fn, ms = 5000) => {
  const end = Date.now() + ms;
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* retry */
    }
    if (Date.now() > end) throw new Error('Timed out waiting');
    await new Promise(r => setTimeout(r, 100));
  }
};

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

// ----------------------------------------------------------------------------------

test('typing, autocorrect and spaces are kept', async ({ win }) => {
  await win.click(EDITOR);
  await win.keyboard.type('hello   world. it is "fine" -- (c) i think');
  await win.waitForTimeout(100);
  assert.equal((await text(win)).trim(), 'Hello   world. It is “fine” — © I think');
  await win.keyboard.press('Control+z');
  assert.ok((await text(win)).length > 0, 'undo after autocorrect keeps text');
});

test('Tab indents the first line, then the paragraph; Shift+Tab undoes', async ({ win }) => {
  await win.click(EDITOR);
  await win.keyboard.type('Paragraph');
  await win.keyboard.press('Home');
  await win.keyboard.press('Tab');
  let [b] = await blocks(win);
  assert.match(b.style, /text-indent: 0.5in/);
  await win.keyboard.press('Tab');
  [b] = await blocks(win);
  assert.match(b.style, /margin-left: 0.5in/);
  await win.keyboard.press('Shift+Tab');
  await win.keyboard.press('Shift+Tab');
  [b] = await blocks(win);
  assert.doesNotMatch(b.style, /margin-left: 0.5in/);
  // Mid-line Tab types a tab character.
  await win.keyboard.press('End');
  await win.keyboard.press('Tab');
  await win.keyboard.type('x');
  assert.equal((await text(win)).trim(), 'Paragraph\tx');
});

test('Markdown shortcuts, lists and checklists', async ({ win }) => {
  await win.click(EDITOR);
  await win.keyboard.type('# Title');
  await win.keyboard.press('Enter');
  await win.keyboard.type('- one');
  await win.keyboard.press('Enter');
  await win.keyboard.type('two');
  await win.keyboard.press('Tab'); // nest
  await win.keyboard.press('Enter');
  await win.keyboard.press('Enter'); // lift out of nested level
  await win.keyboard.press('Enter'); // leave the list
  await win.keyboard.type('[] task');
  const info = await win.evaluate(sel => {
    const root = document.querySelector(sel);
    return {
      h1: root.querySelector('h1')?.innerText,
      nested: !!root.querySelector('ul li ul li'),
      check: root.querySelectorAll('.scribe-check input[type=checkbox]').length,
    };
  }, EDITOR);
  assert.equal(info.h1, 'Title');
  assert.ok(info.nested, 'Tab nests a list item');
  assert.equal(info.check, 1);
  await win.locator('.scribe-check input[type=checkbox]').check();
  await waitFor(() => win.evaluate(() => document.querySelector('.scribe-check')?.getAttribute('data-checked') === 'true'));
});

test('find highlights every match and replace-all is one undo step', async ({ win }) => {
  await win.click(EDITOR);
  await win.keyboard.type('cat dog cat. Cat bird cat');
  await win.keyboard.press('Control+f');
  await win.getByLabel('Find', { exact: true }).fill('cat');
  await waitFor(async () => (await win.locator('.scribe-find-match, .scribe-find-current').count()) === 4);
  assert.match(await win.locator('[role=search]').innerText(), /1 of 4/);
  // Autocorrect capitalized the first word, so two lowercase "cat"s remain.
  await win.getByRole('button', { name: /Aa Match case/ }).click();
  await waitFor(async () => (await win.locator('.scribe-find-match, .scribe-find-current').count()) === 2);
  await win.keyboard.press('Control+h');
  await win.getByLabel('Replace with').fill('fox');
  await win.getByRole('button', { name: 'All', exact: true }).click();
  await waitFor(async () => (await text(win)).trim() === 'Cat dog fox. Cat bird fox');
  await win.keyboard.press('Escape');
  await win.keyboard.press('Control+z');
  await waitFor(async () => (await text(win)).trim() === 'Cat dog cat. Cat bird cat');
});

test('page view flows text onto new pages and a page break starts a page', async ({ win }) => {
  await win.click(EDITOR);
  const para = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. '.repeat(3);
  for (let i = 0; i < 18; i++) {
    await win.keyboard.insertText(para);
    await win.keyboard.press('Enter');
  }
  await win.keyboard.press('Control+Enter');
  await win.keyboard.insertText('After the break');
  await win.waitForTimeout(500);
  const geo = await win.evaluate(sel => {
    const root = document.querySelector(sel);
    const sheets = Array.from(document.querySelectorAll('.scribe-sheet')).map(s => s.getBoundingClientRect());
    const last = Array.from(root.children).at(-1).getBoundingClientRect();
    // Every line of text must sit inside a sheet's text area (never in a gap).
    // Text only (not element boxes or the non-editable "Page break" label).
    const lines = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim() || n.parentElement.closest('[contenteditable="false"]')) continue;
      const r = document.createRange();
      r.selectNodeContents(n);
      lines.push(...Array.from(r.getClientRects()).filter(x => x.height > 0));
    }
    const outside = lines.filter(r => !sheets.some(s => r.top >= s.top + 90 && r.bottom <= s.bottom - 90));
    const pageOfLast = sheets.findIndex(s => last.top >= s.top && last.top <= s.bottom);
    const detail = outside.map(r => {
      const s = sheets.find(sh => r.top >= sh.top - 40 && r.top <= sh.bottom + 40);
      return { top: Math.round(r.top - (s?.top ?? 0)), bottom: Math.round(r.bottom - (s?.top ?? 0)), w: Math.round(r.width) };
    });
    return { sheets: sheets.length, outside: outside.length, detail, pageOfLast, lastTopInSheet: last.top - sheets[pageOfLast]?.top };
  }, EDITOR);
  assert.ok(geo.sheets >= 3, `expected 3+ pages, got ${geo.sheets}`);
  assert.equal(geo.outside, 0, `no text in page gaps or margins: ${JSON.stringify(geo.detail)}`);
  assert.equal(geo.pageOfLast, geo.sheets - 1, 'text after the break is on the last page');
  assert.ok(Math.abs(geo.lastTopInSheet - 96) < 4, `text after the break starts at the top margin (${geo.lastTopInSheet})`);
  assert.match(await win.locator('[data-tour=statusbar]').innerText(), new RegExp(`${geo.sheets} pages`));
});

test('header and footer show live page numbers', async ({ win }) => {
  await win.click(EDITOR);
  await win.keyboard.press('Control+Enter');
  await win.keyboard.type('Page two');
  await clickRibbonTab(win, 'Layout');
  await win.locator('button[aria-label="Page numbers"]').dispatchEvent('mousedown', { button: 0 });
  await win.getByRole('menuitem', { name: /Page 1 of 5/ }).dispatchEvent('mousedown', { button: 0 });
  await waitFor(async () => (await win.locator('.scribe-hf').allInnerTexts()).join('|') === 'Page 1 of 2|Page 2 of 2');
});

test('zoom with keyboard and status bar', async ({ win }) => {
  await win.click(EDITOR);
  await win.keyboard.press('Control+=');
  await waitFor(async () => (await win.locator('[data-tour=zoom]').innerText()).includes('110%'));
  await win.keyboard.press('Control+0');
  await waitFor(async () => (await win.locator('[data-tour=zoom]').innerText()).includes('100%'));
});

test('save as .scribe, reopen, and settings round-trip', async ({ app, win }) => {
  const file = path.join(TMP, `doc-${Date.now()}.scribe`);
  await stubSaveDialog(app, file);
  await win.click(EDITOR);
  await win.keyboard.type('Saved   text');
  await clickRibbonTab(win, 'Layout');
  await win.locator('button[aria-label="Orientation"]').dispatchEvent('mousedown', { button: 0 });
  await win.getByRole('menuitem', { name: 'Landscape' }).dispatchEvent('mousedown', { button: 0 });
  await win.keyboard.press('Control+s');
  await waitFor(() => fs.existsSync(file));
  const saved = JSON.parse(fs.readFileSync(file, 'utf-8'));
  assert.equal(saved.format, 'scribe');
  assert.equal(saved.settings.page.orientation, 'landscape');
  await waitFor(async () => /Saved/.test(await win.locator('[data-tour=statusbar]').innerText()));

  // Open it in a fresh app.
  const second = await launch();
  try {
    await stubOpenDialog(second.app, file);
    await second.win.keyboard.press('Control+o');
    await waitFor(async () => (await text(second.win)).includes('Saved   text'));
    const width = await second.win.evaluate(() => document.querySelector('.scribe-sheet').getBoundingClientRect().width);
    assert.ok(width > 1000, 'landscape page is wide');
    assert.deepEqual(second.errors, []);
  } finally {
    await second.app.close();
  }
});

test('export Word and PDF', async ({ app, win }) => {
  await win.click(EDITOR);
  await win.keyboard.type('Export me');
  const docx = path.join(TMP, `e-${Date.now()}.docx`);
  await stubSaveDialog(app, docx);
  await clickRibbonTab(win, 'File');
  await win.locator('button[aria-label="Export a copy"]').dispatchEvent('mousedown', { button: 0 });
  await win.getByRole('menuitem', { name: /Word document/ }).dispatchEvent('mousedown', { button: 0 });
  await waitFor(() => fs.existsSync(docx) && fs.statSync(docx).size > 1000);
  assert.equal(fs.readFileSync(docx).subarray(0, 2).toString(), 'PK');

  const pdf = path.join(TMP, `e-${Date.now()}.pdf`);
  await stubSaveDialog(app, pdf);
  await win.locator('button[aria-label="Export a copy"]').dispatchEvent('mousedown', { button: 0 });
  await win.getByRole('menuitem', { name: /^PDF/ }).dispatchEvent('mousedown', { button: 0 });
  await waitFor(() => fs.existsSync(pdf) && fs.statSync(pdf).size > 1000, 15000);
  assert.equal(fs.readFileSync(pdf).subarray(0, 5).toString(), '%PDF-');
});

test('undo stress never corrupts the document', async ({ win }) => {
  await win.click(EDITOR);
  for (let i = 0; i < 6; i++) {
    await win.keyboard.type(`Line ${i}`);
    await win.keyboard.press('Control+Enter');
    await win.keyboard.type('- item');
    await win.keyboard.press('Enter');
    await win.keyboard.press('Enter');
  }
  const full = await text(win);
  for (let i = 0; i < 80; i++) await win.keyboard.press('Control+z');
  assert.equal(await win.locator('.scribe-pagebreak-paged, .scribe-pagebreak').count(), 0, 'no stray page breaks');
  for (let i = 0; i < 80; i++) await win.keyboard.press('Control+y');
  assert.equal(await text(win), full);
});

test('format painter copies bold onto other text', async ({ win }) => {
  await win.click(EDITOR);
  await win.keyboard.type('alpha beta');
  await win.keyboard.press('Home');
  await win.keyboard.press('Shift+Control+ArrowRight');
  await win.keyboard.press('Control+b');
  await win.keyboard.press('ArrowLeft');
  await pressButton(win, 'Format painter');
  // Select "beta" with the mouse (painter applies on mouse-up).
  const box = await win.evaluate(sel => {
    const root = document.querySelector(sel);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const i = node.textContent.indexOf('beta');
      if (i >= 0) {
        const r = document.createRange();
        r.setStart(node, i);
        r.setEnd(node, i + 4);
        const b = r.getBoundingClientRect();
        return { x1: b.left + 1, x2: b.right - 1, y: b.top + b.height / 2 };
      }
    }
    return null;
  }, EDITOR);
  await win.mouse.move(box.x1, box.y);
  await win.mouse.down();
  await win.mouse.move(box.x2, box.y, { steps: 5 });
  await win.mouse.up();
  await waitFor(() => win.evaluate(sel => [...document.querySelector(sel).querySelectorAll('span[style*="bold"]')].map(s => s.innerText).join('|').includes('beta'), EDITOR));
});

test('shortcut sheet, outline and templates open', async ({ win }) => {
  await win.click(EDITOR);
  await win.keyboard.press('Control+/');
  await win.getByRole('dialog', { name: 'Keyboard shortcuts' }).waitFor();
  await win.keyboard.press('Escape');
  await win.keyboard.press('Control+n');
  await win.getByRole('button', { name: /MLA Style/ }).click();
  await waitFor(async () => (await win.locator('.scribe-hf').first().innerText()) === 'Lastname 1');
  await win.locator('[data-tour=statusbar] button', { hasText: 'Outline' }).click();
  await win.getByRole('complementary', { name: 'Document outline' }).waitFor();
});

test('crash recovery offers the backup back', async () => {
  const ud = fs.mkdtempSync(path.join(TMP, 'ud-rec-'));
  const first = await launch({}, ud);
  await first.win.click(EDITOR);
  await first.win.keyboard.type('Do not lose me');
  const ok = await first.win.evaluate(() => window.__scribeEmergencyBackup());
  assert.ok(ok, 'backup written');
  // Simulate a crash: kill the process without a clean close.
  const pid = first.app.process().pid;
  if (process.platform === 'win32') execSync(`taskkill /pid ${pid} /T /F`, { stdio: 'ignore' });
  else first.app.process().kill('SIGKILL');
  await new Promise(r => setTimeout(r, 1500));
  const second = await launch({}, ud);
  try {
    await second.win.getByRole('button', { name: 'Restore' }).click({ timeout: 10000 });
    await waitFor(async () => (await text(second.win)).includes('Do not lose me'));
  } finally {
    await second.app.close();
  }
});

test('opening a docx keeps spacing and indents', async ({ app, win }) => {
  // Build a docx with Scribe itself, then open it.
  await win.click(EDITOR);
  await win.keyboard.type('Two  spaces');
  await win.keyboard.press('Home');
  await win.keyboard.press('Tab');
  const docx = path.join(TMP, `rt-${Date.now()}.docx`);
  await stubSaveDialog(app, docx);
  await clickRibbonTab(win, 'File');
  await win.locator('button[aria-label="Export a copy"]').dispatchEvent('mousedown', { button: 0 });
  await win.getByRole('menuitem', { name: /Word document/ }).dispatchEvent('mousedown', { button: 0 });
  await waitFor(() => fs.existsSync(docx) && fs.statSync(docx).size > 1000);
  const other = await launch();
  try {
    await stubOpenDialog(other.app, docx);
    await other.win.keyboard.press('Control+o');
    await waitFor(async () => (await text(other.win)).includes('Two  spaces'));
    const [b] = await blocks(other.win);
    assert.match(b.style, /text-indent: 0.5in/);
  } finally {
    await other.app.close();
  }
});

test('opening a file asks before replacing unsaved changes', async ({ app, win }) => {
  const md = path.join(TMP, `open-${Date.now()}.md`);
  fs.writeFileSync(md, '# Opened file\n\nHello there\n');
  await stubOpenDialog(app, md);
  const dialog = win.getByRole('heading', { name: 'Save changes?' });

  // An empty document is simply replaced: no question, no new window.
  await win.keyboard.press('Control+o');
  await waitFor(async () => (await text(win)).includes('Opened file'));
  assert.equal(await dialog.count(), 0);

  // Unsaved changes: asked first; "Delete changes" opens here.
  await win.click(EDITOR);
  await win.keyboard.press('Control+End');
  await win.keyboard.type(' unsaved words');
  await win.keyboard.press('Control+o');
  await dialog.waitFor();
  await win.getByRole('button', { name: 'Delete changes' }).click();
  await waitFor(async () => !(await text(win)).includes('unsaved words'));
  assert.ok((await text(win)).includes('Opened file'));
  assert.equal(app.windows().length, 1);

  // "Open in new window" keeps this document as it is.
  await win.click(EDITOR);
  await win.keyboard.press('Control+End');
  await win.keyboard.type(' keep me');
  await win.keyboard.press('Control+o');
  await dialog.waitFor();
  await win.getByRole('button', { name: 'Open in new window' }).click();
  await waitFor(() => app.windows().length === 2);
  assert.match(await text(win), /keep me/i);
});

// ----------------------------------------------------------------------------------

const filter = process.argv[2]?.toLowerCase();
let passed = 0;
const failures = [];
for (const t of tests) {
  if (filter && !t.name.toLowerCase().includes(filter)) continue;
  const started = Date.now();
  let ctx = null;
  try {
    ctx = t.fn.length > 0 ? await launch() : null;
    await t.fn(ctx ?? {});
    if (ctx) assert.deepEqual(ctx.errors, [], 'no errors in the page');
    passed++;
    console.log(`  ✓ ${t.name} (${Date.now() - started} ms)`);
  } catch (error) {
    failures.push({ name: t.name, error });
    console.log(`  ✗ ${t.name}\n      ${String(error?.message ?? error).split('\n').join('\n      ')}`);
    if (ctx) await ctx.win.screenshot({ path: path.join(TMP, `${t.name.replace(/\W+/g, '_')}.png`) }).catch(() => undefined);
  } finally {
    if (ctx) await ctx.app.close().catch(() => undefined);
  }
}
console.log(`\n${passed} passed, ${failures.length} failed${failures.length ? ` (screenshots in ${TMP})` : ''}`);
process.exit(failures.length ? 1 : 0);
