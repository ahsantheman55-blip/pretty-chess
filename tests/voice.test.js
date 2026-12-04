import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseVoice } from '../js/speech.js';

const v = (name, lang) => ({ name, lang });

test('Daniel (en-GB) is the chosen voice when present', () => {
  const choice = chooseVoice([v('Samantha', 'en-US'), v('Daniel', 'en-GB'), v('Serena', 'en-GB')]);
  assert.equal(choice.voice.name, 'Daniel');
});

test('without Daniel, another English (UK) voice is used', () => {
  const choice = chooseVoice([v('Samantha', 'en-US'), v('Serena', 'en-GB')]);
  assert.equal(choice.voice.name, 'Serena');
});

test('a voice called Daniel that is not English (UK) is not used', () => {
  const choice = chooseVoice([v('Daniel', 'en-US'), v('Kate', 'en-GB')]);
  assert.equal(choice.voice.name, 'Kate');
});

test('with no English (UK) voice, no American or other voice is chosen', () => {
  const choice = chooseVoice([v('Samantha', 'en-US'), v('Karen', 'en-AU'), v('Moira', 'en-IE')]);
  assert.equal(choice.voice, null);
  assert.match(choice.note, /English \(UK\)/);
});
