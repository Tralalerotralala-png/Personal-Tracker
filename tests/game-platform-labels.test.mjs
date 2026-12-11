import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const games = readFileSync(new URL('../js/ui/games.js', import.meta.url), 'utf8');
const media = readFileSync(new URL('../js/ui/media-library.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');

test('every game exposes independent platform-label checkboxes that persist per game', () => {
  assert.match(games, /const GAME_PLATFORMS=\[/);
  assert.match(games, /GAME_PLATFORMS\.map\(name=>h\('label'/);
  assert.match(games, /platformLabels:\[\.\.\.selectedPlatformLabels\]/);
  assert.match(games, /new Set\(Array\.isArray\(game\.platformLabels\)\?game\.platformLabels:\[\]\)/);
  assert.match(games, /new Set\(Array\.isArray\(existing\?\.platformLabels\)\?existing\.platformLabels:\[\]\)/);
  assert.match(games, /const labels=Array\.isArray\(game\.platformLabels\)\?game\.platformLabels:\[\]/);
  assert.doesNotMatch(games, /game\.showPlatformLabels!==false/);
});

test('comic interior scans use the same page-turn geometry as regular books', () => {
  assert.match(media, /media-page-flip second'},h\('span',\{class:'media-mini-left'\}\)/);
  assert.match(css, /\.media-case-comic\.has-interior-art \.media-mini-left/);
  assert.match(css, /\.media-case-comic\.has-interior-art \.media-mini-right/);
  assert.match(css, /object-fit:contain;object-position:center;\s*background:#fff/);
  assert.doesNotMatch(css, /\.media-case-comic\.has-interior-art \.media-page-flip\{display:none/);
  assert.match(media, /pages\.slice\(index,index\+2\)/);
});
