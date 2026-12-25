// @vitest-environment jsdom
import { Editor } from '@tiptap/core';
import { expect, it } from 'vitest';
import { p, stateOf } from '../core/__tests__/helpers';
import { removeSentences } from '../core/moves';
import { addVariant, selectVariant, updateVariant } from '../core/rewrites';
import { sentenceBlocks } from '../core/sentences';
import { draftExtensions } from './extensions';
import { setSpotlight } from './focus';

it('the spotlight follows a swapped sentence and ends when the sentence is removed', () => {
  const doc = stateOf(p('a', 'One. Two is here. Three.')).doc.toJSON();
  const editor = new Editor({ element: document.createElement('div'), extensions: draftExtensions(), content: doc });
  const { view } = editor;
  const second = () => sentenceBlocks(view.state.doc)[0].sentences[1];
  const lit = () => [...view.dom.querySelectorAll('.in-spotlight')].map((el) => el.textContent).join('');

  setSpotlight(view, second());
  expect(lit()).toBe('Two is here.');
  view.dispatch(addVariant(view.state, second(), false)!);
  view.dispatch(updateVariant(view.state, second(), 1, [{ type: 'text', text: 'Swapped.' }])!);
  view.dispatch(selectVariant(view.state, second(), 1)!);
  expect(lit()).toBe('Swapped.');
  view.dispatch(removeSentences(view.state, [second()])!);
  expect(view.dom.textContent).toBe('One. Three.');
  expect(view.dom.classList.contains('is-dimmed')).toBe(false);
  editor.destroy();
});
