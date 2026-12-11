import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../js/ui/media-library.js', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');

test('album details expose a persistent per-track checklist and optional hybrid rating', () => {
  assert.match(source, /function albumTracklistPanel\(row\)/);
  assert.match(source, /track\.completed/);
  assert.match(source, /target\.completed=completed/);
  assert.match(source, /mediaStarRating\(track\.rating,\{editable:true/);
  assert.match(source, /target\.rating=value/);
  assert.match(source, /saved\.tracklist/);
  assert.match(source, /extras:\s*kind==='albums'\?\[albumTracklistPanel\(row\),albumSongPanel\(row\)\]/);
});

test('tracklist controls have responsive, scoped presentation', () => {
  assert.match(styles, /\.media-library-view \.album-tracklist/);
  assert.match(styles, /\.album-track-row\.is-complete/);
  assert.match(styles, /\.album-track-rating/);
});

// These tests guard the shared, per-track metadata UI and its compact responsive layout.
