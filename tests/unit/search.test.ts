import { describe, expect, it } from 'vitest';
import { createEditor, Descendant, Editor, Node, Transforms } from 'slate';
import { withHistory } from 'slate-history';
import { withPlugins, withSafeHistory } from '../../src/editor/plugins';
import { findMatches, replaceAll, replaceMatch } from '../../src/editor/search';
import { insertTable, setParagraphStyle, toggleChecklist, toggleList } from '../../src/editor/commands';

const make = (children: Descendant[]): Editor => {
  const editor = withSafeHistory(withHistory(withPlugins(createEditor())));
  editor.children = JSON.parse(JSON.stringify(children));
  Editor.normalize(editor, { force: true });
  return editor;
};

const p = (...children: { text: string; bold?: boolean }[]) => ({ type: 'paragraph', children }) as unknown as Descendant;
const all = (editor: Editor) => editor.children.map(n => Node.string(n));
const loose = { matchCase: false, wholeWord: false };

describe('find & replace', () => {
  it('finds case-insensitively by default and respects match case', () => {
    const editor = make([p({ text: 'Cat cat CAT' })]);
    expect(findMatches(editor, 'cat', loose)).toHaveLength(3);
    expect(findMatches(editor, 'cat', { matchCase: true, wholeWord: false })).toHaveLength(1);
  });

  it('whole words skips matches inside longer words', () => {
    const editor = make([p({ text: 'cat concatenate cat.' })]);
    expect(findMatches(editor, 'cat', loose)).toHaveLength(3);
    expect(findMatches(editor, 'cat', { matchCase: false, wholeWord: true })).toHaveLength(2);
  });

  it('finds a word split across bold and plain runs', () => {
    const editor = make([p({ text: 'hel', bold: true }, { text: 'lo world' })]);
    const [m] = findMatches(editor, 'hello', loose);
    expect(m).toBeDefined();
    expect(Editor.string(editor, m)).toBe('hello');
  });

  it('replaces one match', () => {
    const editor = make([p({ text: 'a cat and a cat' })]);
    const matches = findMatches(editor, 'cat', loose);
    expect(replaceMatch(editor, matches[1], 'dog')).toBe(true);
    expect(all(editor)).toEqual(['a cat and a dog']);
  });

  it('replace all works across blocks and undoes in one step', () => {
    const editor = make([p({ text: 'cat cat' }), p({ text: 'the cat' })]);
    expect(replaceAll(editor, 'cat', 'lion', loose)).toBe(3);
    expect(all(editor)).toEqual(['lion lion', 'the lion']);
    editor.undo();
    expect(all(editor)).toEqual(['cat cat', 'the cat']);
  });

  it('replace with nothing deletes matches', () => {
    const editor = make([p({ text: 'um so um yes' })]);
    replaceAll(editor, 'um ', '', loose);
    expect(all(editor)).toEqual(['so yes']);
  });

  it('empty query finds nothing', () => {
    const editor = make([p({ text: 'anything' })]);
    expect(findMatches(editor, '', loose)).toEqual([]);
    expect(replaceAll(editor, '', 'x', loose)).toBe(0);
  });
});

describe('toggleList', () => {
  it('turns paragraphs into a list and back', () => {
    const editor = make([p({ text: 'one' }), p({ text: 'two' })]);
    Transforms.select(editor, { anchor: { path: [0, 0], offset: 0 }, focus: { path: [1, 0], offset: 3 } });
    expect(toggleList(editor, 'bulleted-list')).toBe(true);
    expect((editor.children[0] as { type: string }).type).toBe('bulleted-list');
    expect(all(editor)).toEqual(['onetwo']);

    // Switch bullets to numbers.
    toggleList(editor, 'numbered-list');
    expect((editor.children[0] as { type: string }).type).toBe('numbered-list');

    // And back to paragraphs.
    toggleList(editor, 'numbered-list');
    expect(editor.children.map(n => (n as { type: string }).type)).toEqual(['paragraph', 'paragraph']);
    expect(all(editor)).toEqual(['one', 'two']);
  });

  it('a list item can become a heading or a to-do', () => {
    const editor = make([p({ text: 'one' }), p({ text: 'two' })]);
    Transforms.select(editor, { anchor: { path: [0, 0], offset: 0 }, focus: { path: [1, 0], offset: 3 } });
    toggleList(editor, 'bulleted-list');
    Transforms.select(editor, { path: [0, 0, 0], offset: 1 });
    setParagraphStyle(editor, 'heading-one');
    expect(editor.children.map(n => (n as { type: string }).type)).toEqual(['heading-one', 'bulleted-list']);
    Transforms.select(editor, { path: [1, 0, 0], offset: 1 });
    toggleChecklist(editor);
    expect(editor.children.map(n => (n as { type: string }).type)).toEqual(['heading-one', 'check-list-item']);
    expect(all(editor)).toEqual(['one', 'two']);
  });

  it('refuses inside a table cell and leaves the table intact', () => {
    const editor = make([p({ text: '' })]);
    Transforms.select(editor, { path: [0, 0], offset: 0 });
    insertTable(editor, 2, 2);
    const before = JSON.stringify(editor.children);
    const [cell] = Editor.nodes(editor, { at: [], match: n => (n as { type?: string }).type === 'table-cell' });
    Transforms.select(editor, Editor.start(editor, cell[1]));
    expect(toggleList(editor, 'bulleted-list')).toBe(false);
    expect(JSON.stringify(editor.children)).toBe(before);
  });
});
