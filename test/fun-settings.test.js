'use strict';
// Every fun element has a setting: each key in the settings dialog has a default and is read somewhere in the views' source.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src');
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.ts') ? [path.join(d, e.name)] : []);
const settings = fs.readFileSync(path.join(SRC, 'settings.ts'), 'utf8');
const groups = settings.slice(settings.indexOf('const GROUPS'), settings.indexOf('const mine'));
const VIEWS = ['factory', 'office', 'dunes'];
const keys = [...groups.matchAll(/\['(\w+)', '/g)].map(m => m[1]).filter(k => !VIEWS.includes(k));
const defs = new Set([...(/DEF: Record<string, boolean> = \{([^}]*)\}/.exec(settings) || [, ''])[1].matchAll(/(\w+):/g)].map(m => m[1]));
const nums = new Set([...(/NUM: Record<string, \[number, number, number\]> = \{([^}]*)\}/.exec(settings) || [, ''])[1].matchAll(/(\w+):/g)].map(m => m[1]));

test('settings: every key in the dialog has a default', () => {
  assert.ok(keys.length > 20, 'found the dialog keys');
  for (const k of keys) assert.ok(defs.has(k) || nums.has(k), `${k} is in GROUPS but has no entry in DEF or NUM`);
});

test('settings: every key in the dialog is read by the code it controls', () => {
  const files = walk(SRC).filter(f => path.basename(f) !== 'settings.ts' && !f.endsWith('.d.ts')).map(f => fs.readFileSync(f, 'utf8'));
  for (const k of keys) assert.ok(files.some(s => s.includes(`'${k}'`)), `${k} is a setting but no source file reads it`);
});

test('settings: the fun elements of all three views have toggles', () => {
  for (const k of ['sculptures', 'crew', 'smoke', 'homes', 'crawlers', 'scenery', 'port', 'flybys', 'duels', 'abductions']) assert.ok(keys.includes(k), `${k} is missing from the dialog`);
});
