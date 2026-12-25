import { describe, expect, it } from 'vitest';
import { acceptAllRewrites, acceptRewrite, addVariant, addWordings, commentRanges, removeCommentMark, removeVariant, selectVariant, setReview, updateVariant, variantsOf } from '../rewrites';
import type { InlineJSON } from '../sentences';
import { at, bold, br, cite, comment, edit, lines, p, rewrite, rewrites, run, sentence, stateOf, t } from './helpers';

const words = (json: InlineJSON) => json.map((n) => n.text ?? '*').join('');
const text = (value: string): InlineJSON => [{ type: 'text', text: value }];
const variants = (state: ReturnType<typeof stateOf>, name: string) => variantsOf(sentence(state, name)).map(words);
const three = () => stateOf(p('a', 'One. ', t('Two.', rewrite('r', ['Two.', 'Second.', '']))  , ' Three.'));

describe('variants', () => {
  it('starts a rewrite with a copy or a blank, without changing the text', () => {
    const state = stateOf(p('a', 'One. Two.'));
    const copied = run(state, (s) => addVariant(s, sentence(s, 'One.'), true));
    expect(variants(copied, 'One.')).toEqual(['One.', 'One.']);
    const blank = run(copied, (s) => addVariant(s, sentence(s, 'One.'), false));
    expect(variants(blank, 'One.')).toEqual(['One.', 'One.', '']);
    expect(sentence(blank, 'One.').rewrite!.selected).toBe(0);
    expect(lines(blank)).toEqual(['One. Two.']);
  });

  it('adds suggested wordings once, with the citations of the sentence', () => {
    let state = stateOf(p('a', 'One. ', 'Two is here ', cite('x'), '. Three.'));
    const two = () => sentence(state, 'Two is here .');
    state = run(state, (s) => addWordings(s, two(), ['Here is two.', ' Here is\n two. ', '', 'Is two here?']));
    expect(variants(state, 'Two is here .')).toEqual(['Two is here *.', 'Here is two *.', 'Is two here *?']);
    expect(two().rewrite!.selected).toBe(0);
    expect(addWordings(state, two(), ['Here is two.'])).toBeNull();
    state = run(state, (s) => selectVariant(s, two(), 1));
    expect(lines(state)[0]).toContain('Here is two');
  });

  it('swaps a variant in and back, with marks and atoms', () => {
    let state = stateOf(p('a', 'One. ', t('Two', bold), cite('x'), '. Three.'));
    const before = state.doc.textContent;
    state = run(state, (s) => addVariant(s, sentence(s, 'Two.'), false));
    state = run(state, (s) => updateVariant(s, sentence(s, 'Two.'), 1, text('Another. With more.')));
    state = run(state, (s) => selectVariant(s, sentence(s, 'Two.'), 1));
    expect(lines(state)).toEqual(['One. Another. With more. Three.']);
    state = run(state, (s) => selectVariant(s, sentence(s, 'Another. With more.'), 0));
    expect(state.doc.textContent).toBe(before);
    expect(sentence(state, 'Two.').content.firstChild!.marks.some((m) => m.type.name === 'bold')).toBe(true);
    expect(sentence(state, 'Two.').content.child(1).attrs.refIds).toEqual(['x']);
    expect(variants(state, 'Two.')).toEqual(['Two*.', 'Another. With more.']);
  });

  describe('of a sentence that was split', () => {
    const whole = 'Beta walks slow and Gamma runs.';
    const other = 'Beta strolls while Gamma runs.';
    const split = () => {
      const state = stateOf(p('a', 'One. ', t(whole, rewrite('r', [whole, other])), ' Three.'), p('b', 'End.'));
      return edit(state, (tr) => tr.split(at(state, 'a', 20)));
    };

    it('replaces every half, and comes back as one sentence', () => {
      for (const half of ['Beta walks slow', 'and Gamma runs.']) {
        const first = half.startsWith('Beta');
        let state = run(split(), (s) => selectVariant(s, sentence(s, half), 1));
        expect(lines(state)).toEqual(first ? [`One. ${other}`, 'Three.', 'End.'] : ['One.', `${other} Three.`, 'End.']);
        expect(variants(state, other)).toEqual([whole, other]);
        state = run(state, (s) => selectVariant(s, sentence(s, other), 0));
        expect(lines(state)).toEqual(first ? [`One. ${whole}`, 'Three.', 'End.'] : ['One.', `${whole} Three.`, 'End.']);
      }
    });

    it('stays in its half when it was written for that half, and is kept when the other half goes', () => {
      let state = run(split(), (s) => addVariant(s, sentence(s, 'Beta walks slow'), false));
      state = run(state, (s) => updateVariant(s, sentence(s, 'Beta walks slow'), 2, text('Beta walks')));
      const own = run(state, (s) => selectVariant(s, sentence(s, 'Beta walks slow'), 2));
      expect(lines(own).map((l) => l.trim())).toEqual(['One. Beta walks', 'and Gamma runs. Three.', 'End.']);
      state = run(state, (s) => selectVariant(s, sentence(s, 'and Gamma runs.'), 1));
      expect(variants(state, other)).toEqual([whole, other, 'Beta walks']);
    });

    it('removes a paragraph that only held the other half', () => {
      const state = stateOf(p('a', t(whole, rewrite('r', [whole, other]))));
      const halves = edit(state, (tr) => tr.split(at(state, 'a', 15)));
      expect(lines(run(halves, (s) => selectVariant(s, sentence(s, 'Beta walks slow'), 1)))).toEqual([other]);
    });
  });

  it('cannot choose or type a blank into the document', () => {
    const state = three();
    expect(selectVariant(state, sentence(state, 'Two.'), 2)).toBeNull();
    expect(updateVariant(state, sentence(state, 'Two.'), 0, text('  '))).toBeNull();
  });

  it('edits the chosen variant in the document and others in place, without stray spaces', () => {
    let state = run(three(), (s) => updateVariant(s, sentence(s, 'Two.'), 0, text(' Changed. ')));
    expect(lines(state)).toEqual(['One. Changed. Three.']);
    state = run(state, (s) => updateVariant(s, sentence(s, 'Changed.'), 1, text('Third')));
    expect(lines(state)).toEqual(['One. Changed. Three.']);
    expect(variants(state, 'Changed.')).toEqual(['Changed.', 'Third', '']);
  });

  it('edits a sentence that has no variants', () => {
    const state = run(stateOf(p('a', 'One. Two.')), (s) => updateVariant(s, sentence(s, 'One.'), 0, text('First.')));
    expect(lines(state)).toEqual(['First. Two.']);
    expect(rewrites(state)).toEqual([]);
  });

  it('rejects content that does not fit the schema and strips unsafe links', () => {
    const state = three();
    expect(updateVariant(state, sentence(state, 'Two.'), 1, [{ type: 'paragraph' }])).toBeNull();
    expect(updateVariant(state, sentence(state, 'Two.'), 1, [{ type: 'nonsense' }])).toBeNull();
    const link = { type: 'link', attrs: { href: 'javascript:alert(1)' } };
    const bad = stateOf(p('a', t('Two.', state.schema.marks.rewrite.create({ id: 'r', selected: 0, variants: [[], [{ type: 'text', text: 'Click', marks: [link] }]] }))));
    const out = run(bad, (s) => selectVariant(s, sentence(s, 'Two.'), 1));
    expect(JSON.stringify(sentence(out, 'Click').content)).not.toContain('javascript');
  });

  it('removes variants: other, chosen, and the last but one', () => {
    let state = run(three(), (s) => removeVariant(s, sentence(s, 'Two.'), 2));
    expect(variants(state, 'Two.')).toEqual(['Two.', 'Second.']);
    state = run(state, (s) => removeVariant(s, sentence(s, 'Two.'), 0));
    expect(lines(state)).toEqual(['One. Second. Three.']);
    expect(rewrites(state)).toEqual([]);
  });

  it('refuses to remove the chosen variant when only blanks would be left', () => {
    const state = stateOf(p('a', t('Two.', rewrite('r', ['Two.', '']))));
    expect(removeVariant(state, sentence(state, 'Two.'), 0)).toBeNull();
  });

  it('keeps the review mark across a swap', () => {
    let state = run(three(), (s) => setReview(s, [sentence(s, 'Two.')], true));
    state = run(state, (s) => selectVariant(s, sentence(s, 'Two.'), 1));
    expect(sentence(state, 'Second.').review).toBe(true);
    state = run(state, (s) => setReview(s, [sentence(s, 'Second.')], false));
    expect(sentence(state, 'Second.').review).toBe(false);
  });

  it('accepts one or all without touching the text', () => {
    const state = stateOf(p('a', t('One.', rewrite('r', ['One.', 'x'])), ' ', t('Two.', rewrite('q', ['Two.', 'y']))));
    const one = run(state, (s) => acceptRewrite(s, sentence(s, 'One.')));
    expect(rewrites(one).map((r) => r.id)).toEqual(['q']);
    const all = run(state, acceptAllRewrites);
    expect(rewrites(all)).toEqual([]);
    expect(lines(all)).toEqual(['One. Two.']);
    expect(acceptAllRewrites(all)).toBeNull();
  });

  it('finds a rewritten sentence again after its text changed', () => {
    const stale = sentence(three(), 'Two.');
    const state = run(three(), (s) => updateVariant(s, stale, 0, text('Newer.')));
    expect(addVariant(state, stale, true)).not.toBeNull();
  });
});

describe('comment marks', () => {
  it('overlap, and one can go without the other', () => {
    const state = stateOf(p('a', t('ab', comment('1')), t('cd', comment('1'), comment('2')), br(), t('ef', comment('2'))));
    expect(commentRanges(state.doc).get('1')).toEqual([{ from: 1, to: 5 }]);
    expect(commentRanges(state.doc).get('2')).toEqual([{ from: 3, to: 5 }, { from: 6, to: 8 }]);
    const left = run(state, (s) => removeCommentMark(s, '1'));
    expect([...commentRanges(left.doc).keys()]).toEqual(['2']);
  });
});
