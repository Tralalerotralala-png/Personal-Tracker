import test from 'node:test';
import assert from 'node:assert/strict';
import { orderedBots, PINNED_BOT_IDS, TRACKED_BOTS } from '../js/data/bots.js';
import { DEFAULT_LAYOUTS } from '../js/data/defaults.js';
import { readingOrder } from '../js/widgets/layout.js';

test('Voltaire and Kemonito stay at the top of the bot list', () => {
  assert.deepEqual(PINNED_BOT_IDS, ['voltaire', 'kemonito']);
  assert.deepEqual(orderedBots().map((bot) => bot.id), ['voltaire', 'kemonito']);
  assert.deepEqual(
    orderedBots([
      { id: 'alvidaa', name: 'Alvidaa' },
      { id: 'kemonito', name: 'Kemonito' },
      { id: 'voltaire', name: 'Voltaire' },
    ]).map((bot) => bot.id),
    ['voltaire', 'kemonito', 'alvidaa'],
  );
  assert.equal(TRACKED_BOTS.every((bot) => bot.host === 'Termux'), true);
});

test('Overview default layouts put the bots widget first', () => {
  assert.equal(readingOrder(DEFAULT_LAYOUTS.desktop)[0].id, 'bots');
  assert.equal(DEFAULT_LAYOUTS.mobile[0].id, 'bots');
});
