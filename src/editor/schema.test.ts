// @vitest-environment jsdom
import { DOMParser, DOMSerializer } from '@tiptap/pm/model';
import { describe, expect, it } from 'vitest';
import { bold, cite, comment, ids, li, note, p, review, rewrite, stateOf, t, topic, ul } from '../core/__tests__/helpers';
import { emptyDoc, parseDoc, schema } from './schema';

const fromHTML = (html: string) => {
  const root = document.createElement('div');
  root.innerHTML = html;
  return DOMParser.fromSchema(schema).parse(root);
};

const full = () =>
  stateOf(
    topic('t', 'Topic'),
    p('a', t('One.', rewrite('r', ['One.', 'Uno.'], 0), review, comment('c1'), comment('c2')), ' ', t('Two', bold), cite('x', 'y'), '.', note('Say "hi" <b>')),
    ul('u', li('i', p('b', 'Item.'))),
  );

describe('clipboard round trip', () => {
  it('keeps ids, marks, variants and atoms', () => {
    const root = document.createElement('div');
    root.append(DOMSerializer.fromSchema(schema).serializeFragment(full().doc.content));
    expect(fromHTML(root.innerHTML).toJSON()).toEqual(full().doc.toJSON());
  });

  it('drops scripts, unsafe links and broken rewrite data', () => {
    const doc = fromHTML(
      `<p onclick="x()">A<script>alert(1)</script><a href="javascript:alert(1)">b</a><a href="https://ok.example">c</a>` +
        `<span data-rewrite='{"id":1}'>d</span><img src="x" onerror="alert(1)"><span data-comment="">e</span>` +
        `<span data-rewrite='{"id":"r","variants":[[],[]],"selected":"0"}'>f</span>` +
        `<span data-rewrite='{"id":"r","variants":[[null],[]],"selected":0}'>g</span></p>`,
    );
    expect(doc.textContent).toBe('Abcdefg');
    const json = JSON.stringify(doc);
    expect(json).not.toMatch(/javascript|alert|rewrite|comment/);
    expect(json).toContain('https://ok.example');
  });

  it('only allows topics at the top level', () => {
    expect(fromHTML('<ul><li><div data-topic>In a list</div></li></ul>').firstChild!.type.name).not.toBe('outlineTopic');
  });
});

describe('parseDoc', () => {
  it('returns a stored document unchanged', () => {
    expect(parseDoc(full().doc.toJSON()).eq(full().doc)).toBe(true);
    expect(parseDoc(emptyDoc()).childCount).toBe(1);
  });

  it('gives missing and repeated ids a new one', () => {
    const doc = parseDoc({ type: 'doc', content: [p('same', 'A').toJSON(), p('same', 'B').toJSON(), { type: 'paragraph' }] });
    expect(doc.firstChild!.attrs.id).toBe('same');
    const all = [0, 1, 2].map((i) => doc.child(i).attrs.id);
    expect(new Set(all).size).toBe(3);
    expect(all).not.toContain(null);
  });

  it('drops unsafe links and keeps their text', () => {
    const link = (href: string) => ({ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href } }] });
    const doc = parseDoc({ type: 'doc', content: [{ type: 'paragraph', content: [link('javascript:1'), link('https://a.b')] }] });
    expect(doc.textContent).toBe('xx');
    expect(JSON.stringify(doc)).not.toContain('javascript');
    expect(JSON.stringify(doc)).toContain('https://a.b');
  });

  it('throws on a document it cannot represent, instead of opening it empty', () => {
    expect(() => parseDoc({ type: 'doc', content: [{ type: 'mystery' }] })).toThrow();
    expect(() => parseDoc({ type: 'doc', content: [] })).toThrow();
    expect(() => parseDoc({ type: 'doc', content: [{ type: 'bulletList', content: [p('a', 'x').toJSON()] }] })).toThrow();
  });
});

it('exposes ids for the helpers', () => expect(ids(full())).toEqual(['t', 'a', 'u', 'i', 'b']));
