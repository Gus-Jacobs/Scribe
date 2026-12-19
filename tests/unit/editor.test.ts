import { describe, expect, it } from 'vitest';
import { createEditor, Descendant, Editor, Node, Transforms } from 'slate';
import { withHistory } from 'slate-history';
import { withPlugins, withSafeHistory, setEditorOptions } from '../../src/editor/plugins';
import {
  changeIndent,
  insertPageBreak,
  insertTable,
  liftListItem,
  moveToAdjacentCell,
  nestListItem,
  setParagraphStyle,
  toggleChecklist,
  toggleFirstLine,
} from '../../src/editor/commands';

const make = (children: Descendant[]): Editor => {
  const editor = withSafeHistory(withHistory(withPlugins(createEditor())));
  editor.children = JSON.parse(JSON.stringify(children));
  Editor.normalize(editor, { force: true });
  return editor;
};

const p = (text: string, extra: Record<string, unknown> = {}) => ({ type: 'paragraph', ...extra, children: [{ text }] });

const type = (editor: Editor, text: string) => {
  for (const ch of text) editor.insertText(ch);
};

/** Strip generated heading ids so snapshots are stable. */
const clean = (nodes: unknown): unknown =>
  JSON.parse(JSON.stringify(nodes, (k, v) => (k === 'id' ? undefined : v)));

const caretAtEnd = (editor: Editor) => Transforms.select(editor, Editor.end(editor, []));

describe('markdown shortcuts', () => {
  it('"# " makes a heading and undo restores the literal text', () => {
    const editor = make([p('')]);
    caretAtEnd(editor);
    type(editor, '# ');
    expect((editor.children[0] as { type: string }).type).toBe('heading-one');
    expect(Node.string(editor)).toBe('');
    editor.undo();
    expect((editor.children[0] as { type: string }).type).toBe('paragraph');
    expect(Node.string(editor)).toBe('# ');
  });

  it('"- " starts a bulleted list; Enter on an empty item leaves the list', () => {
    const editor = make([p('')]);
    caretAtEnd(editor);
    type(editor, '- ');
    type(editor, 'one');
    editor.insertBreak();
    type(editor, 'two');
    editor.insertBreak();
    editor.insertBreak(); // empty item -> leave list
    type(editor, 'after');
    expect(clean(editor.children)).toEqual([
      {
        type: 'bulleted-list',
        children: [
          { type: 'list-item', children: [{ text: 'One' }] },
          { type: 'list-item', children: [{ text: 'Two' }] },
        ],
      },
      { type: 'paragraph', children: [{ text: 'After' }] },
    ]);
  });

  it('"1. " numbered, "[] " checklist, "---" + Enter rule', () => {
    const editor = make([p('')]);
    caretAtEnd(editor);
    type(editor, '1. ');
    expect((editor.children[0] as { type: string }).type).toBe('numbered-list');

    const e2 = make([p('')]);
    caretAtEnd(e2);
    type(e2, '[] ');
    expect(e2.children[0]).toMatchObject({ type: 'check-list-item', checked: false });

    const e3 = make([p('')]);
    caretAtEnd(e3);
    type(e3, '---');
    e3.insertBreak();
    expect((e3.children as { type: string }[]).map(n => n.type)).toEqual(['horizontal-rule', 'paragraph']);
  });

  it('can be switched off', () => {
    const editor = make([p('')]);
    setEditorOptions(editor, { markdownShortcuts: false });
    caretAtEnd(editor);
    type(editor, '# ');
    expect((editor.children[0] as { type: string }).type).toBe('paragraph');
  });
});

describe('autocorrect', () => {
  it('smart quotes, apostrophes, em dash, symbols and capitals', () => {
    const editor = make([p('')]);
    caretAtEnd(editor);
    type(editor, 'she said "don\'t" -- fine (c) 2026... ok. next i think');
    expect(Node.string(editor)).toBe('She said “don’t” — fine © 2026… ok. Next I think');
  });

  it('does not capitalize after abbreviations', () => {
    const editor = make([p('')]);
    caretAtEnd(editor);
    type(editor, 'Use e.g. apples');
    expect(Node.string(editor)).toBe('Use e.g. apples');
  });

  it('undo reverts just the correction', () => {
    const editor = make([p('')]);
    caretAtEnd(editor);
    type(editor, 'a--b');
    expect(Node.string(editor)).toBe('A—b');
    editor.undo();
    expect(Node.string(editor)).toBe('A--b');
  });
});

describe('lists: Tab / Shift+Tab', () => {
  const list = () => [
    {
      type: 'bulleted-list',
      children: [
        { type: 'list-item', children: [{ text: 'a' }] },
        { type: 'list-item', children: [{ text: 'b' }] },
        { type: 'list-item', children: [{ text: 'c' }] },
      ],
    },
  ];

  it('nests under the previous item and lifts back out in order', () => {
    const editor = make(list() as Descendant[]);
    Transforms.select(editor, Editor.start(editor, [0, 1]));
    nestListItem(editor);
    expect(clean(editor.children)).toEqual([
      {
        type: 'bulleted-list',
        children: [
          {
            type: 'list-item',
            children: [
              { type: 'paragraph', children: [{ text: 'a' }] },
              { type: 'bulleted-list', children: [{ type: 'list-item', children: [{ text: 'b' }] }] },
            ],
          },
          { type: 'list-item', children: [{ text: 'c' }] },
        ],
      },
    ]);
    // c nests into the same sub-list
    Transforms.select(editor, Editor.start(editor, [0, 1]));
    nestListItem(editor);
    expect(Node.string(Node.get(editor, [0, 0, 1]))).toBe('bc');

    // lift b: c must stay after b (becomes b's sub-item)
    Transforms.select(editor, Editor.start(editor, [0, 0, 1, 0]));
    liftListItem(editor);
    expect(Node.string(editor)).toBe('abc');
    const top = editor.children[0] as { children: unknown[] };
    expect(top.children).toHaveLength(2);
  });

  it('Shift+Tab at the top level turns the item into a paragraph', () => {
    const editor = make(list() as Descendant[]);
    Transforms.select(editor, Editor.start(editor, [0, 1]));
    liftListItem(editor);
    expect((editor.children as { type: string }[]).map(n => n.type)).toEqual([
      'bulleted-list',
      'paragraph',
      'bulleted-list',
    ]);
  });

  it('Backspace at the start of an item removes the bullet', () => {
    const editor = make(list() as Descendant[]);
    Transforms.select(editor, Editor.start(editor, [0, 2]));
    editor.deleteBackward('character');
    expect((editor.children as { type: string }[]).map(n => n.type)).toEqual(['bulleted-list', 'paragraph']);
  });
});

describe('indentation', () => {
  it('first-line indent toggles and Backspace at line start removes it', () => {
    const editor = make([p('Hello')]);
    Transforms.select(editor, Editor.start(editor, [0]));
    toggleFirstLine(editor, 'firstLine');
    expect(editor.children[0]).toMatchObject({ firstLineIndent: true });
    toggleFirstLine(editor, 'hanging');
    expect(editor.children[0]).toMatchObject({ hangingIndent: true });
    expect((editor.children[0] as { firstLineIndent?: boolean }).firstLineIndent).toBeUndefined();
    editor.deleteBackward('character');
    expect((editor.children[0] as { hangingIndent?: boolean }).hangingIndent).toBeUndefined();
    expect(Node.string(editor)).toBe('Hello');
  });

  it('indent applies once per paragraph (not to containers)', () => {
    const editor = make([p('a'), p('b')]);
    Transforms.select(editor, { anchor: Editor.start(editor, [0]), focus: Editor.end(editor, [1]) });
    changeIndent(editor, 1);
    changeIndent(editor, 1);
    expect(editor.children).toMatchObject([{ indent: 2 }, { indent: 2 }]);
    changeIndent(editor, -1);
    expect(editor.children).toMatchObject([{ indent: 1 }, { indent: 1 }]);
  });
});

describe('blocks', () => {
  it('Enter at the end of a heading starts normal text', () => {
    const editor = make([{ type: 'heading-one', children: [{ text: 'Title' }] }] as Descendant[]);
    caretAtEnd(editor);
    editor.insertBreak();
    type(editor, 'body');
    expect((editor.children as { type: string }[]).map(n => n.type)).toEqual(['heading-one', 'paragraph']);
  });

  it('checklist: Enter starts an unchecked item, empty Enter leaves', () => {
    const editor = make([{ type: 'check-list-item', checked: true, children: [{ text: 'done' }] }] as Descendant[]);
    caretAtEnd(editor);
    editor.insertBreak();
    expect(editor.children[1]).toMatchObject({ type: 'check-list-item', checked: false });
    editor.insertBreak();
    expect(editor.children[1]).toMatchObject({ type: 'paragraph' });
  });

  it('toggleChecklist converts paragraphs and back', () => {
    const editor = make([p('a')]);
    caretAtEnd(editor);
    toggleChecklist(editor);
    expect(editor.children[0]).toMatchObject({ type: 'check-list-item', checked: false });
    toggleChecklist(editor);
    expect(editor.children[0]).toMatchObject({ type: 'paragraph' });
  });

  it('paragraph styles', () => {
    const editor = make([p('a')]);
    caretAtEnd(editor);
    setParagraphStyle(editor, 'heading-two');
    expect(editor.children[0]).toMatchObject({ type: 'heading-two' });
    setParagraphStyle(editor, 'paragraph');
    expect(editor.children[0]).toMatchObject({ type: 'paragraph' });
  });

  it('page break splits the paragraph and is ONE undo step', () => {
    const editor = make([p('beforeafter')]);
    Transforms.select(editor, { path: [0, 0], offset: 6 });
    insertPageBreak(editor);
    expect((editor.children as { type: string }[]).map(n => n.type)).toEqual(['paragraph', 'page-break', 'paragraph']);
    expect(Node.string(editor.children[2])).toBe('after');
    type(editor, 'X');
    editor.undo(); // typing
    editor.undo(); // page break
    expect(clean(editor.children)).toEqual([p('beforeafter')]);
  });

  it('page break at the end leaves an empty line to type on', () => {
    const editor = make([p('text')]);
    caretAtEnd(editor);
    insertPageBreak(editor);
    expect((editor.children as { type: string }[]).map(n => n.type)).toEqual(['paragraph', 'page-break', 'paragraph']);
    expect(editor.selection?.anchor.path[0]).toBe(2);
  });
});

describe('tables', () => {
  it('Tab moves through cells and adds a row at the end; Enter stays in the cell', () => {
    const editor = make([p('')]);
    caretAtEnd(editor);
    insertTable(editor, 1, 2);
    const tablePath = (editor.children as { type: string }[]).findIndex(n => n.type === 'table');
    type(editor, 'a');
    moveToAdjacentCell(editor, false);
    type(editor, 'b');
    editor.insertBreak();
    type(editor, 'c');
    moveToAdjacentCell(editor, false); // adds a row
    type(editor, 'd');
    const table = editor.children[tablePath] as { children: { children: unknown[] }[] };
    expect(table.children).toHaveLength(2);
    expect(Node.string(Node.get(editor, [tablePath, 0, 1]))).toBe('b\nc');
    expect(Node.string(Node.get(editor, [tablePath, 1, 0]))).toBe('d');
    moveToAdjacentCell(editor, true);
    expect(editor.selection?.anchor.path.slice(0, 3)).toEqual([tablePath, 0, 1]);
  });
});

describe('inserting blocks from inside a table', () => {
  it('page break, rule and tables go after the table, never inside a row', () => {
    const editor = make([p('')]);
    caretAtEnd(editor);
    insertTable(editor, 1, 2);
    type(editor, 'x');
    insertPageBreak(editor);
    expect((editor.children as { type: string }[]).map(n => n.type)).toEqual([
      'paragraph',
      'table',
      'page-break',
      'paragraph',
    ]);
    const table = editor.children[1] as { children: { children: { type: string }[] }[] };
    expect(table.children[0].children.map(c => c.type)).toEqual(['table-cell', 'table-cell']);
    Transforms.select(editor, Editor.start(editor, [1, 0, 1]));
    insertTable(editor, 1, 1);
    expect((editor.children as { type: string }[]).map(n => n.type)).toEqual([
      'paragraph',
      'table',
      'table',
      'paragraph',
      'page-break',
      'paragraph',
    ]);
  });
});

describe('undo safety', () => {
  it('survives a long edit session undone and redone completely', () => {
    const start = [p('Intro'), { type: 'heading-one', children: [{ text: 'Head' }] }, p('Body text here')];
    const editor = make(start as Descendant[]);
    const initial = clean(editor.children);
    caretAtEnd(editor);
    for (let i = 0; i < 4; i++) {
      type(editor, ` word${i}`);
      editor.insertBreak();
      insertPageBreak(editor);
      type(editor, '- item');
      editor.insertBreak();
      type(editor, 'next');
      nestListItem(editor);
      editor.insertBreak();
      editor.insertBreak();
      editor.insertBreak();
      insertTable(editor, 2, 2);
      type(editor, 'cell');
      moveToAdjacentCell(editor, false);
      caretAtEnd(editor);
      editor.deleteBackward('character');
    }
    const edited = clean(editor.children);
    let guard = 0;
    while (editor.history.undos.length > 0 && guard++ < 500) editor.undo();
    expect(clean(editor.children)).toEqual(initial);
    guard = 0;
    while (editor.history.redos.length > 0 && guard++ < 500) editor.redo();
    expect(clean(editor.children)).toEqual(edited);
  });

  it('a failing undo restores the document instead of crashing', () => {
    const editor = make([p('abc')]);
    caretAtEnd(editor);
    type(editor, 'd');
    // Corrupt the history so the inverse op points nowhere.
    editor.history.undos.push({ operations: [{ type: 'remove_node', path: [9], node: p('x') }], selectionBefore: null } as never);
    const before = clean(editor.children);
    expect(() => editor.undo()).not.toThrow();
    expect(clean(editor.children)).toEqual(before);
    editor.undo();
    expect(Node.string(editor)).toBe('abc');
  });
});
