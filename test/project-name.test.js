'use strict';
// The factory, office and farm of a project carry the name of its main project folder: the folder the session started in, or the
// repository it belongs to (a subfolder, a Claude Code worktree, a git worktree), never a folder the session cd'd into later.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { Harness, until } = require('./harness');

const now = () => new Date().toISOString();
const line = (sid, cwd, text) => ({ type: 'user', timestamp: now(), sessionId: sid, cwd, message: { role: 'user', content: text } });
const nameOf = async h => { let s; await until(async () => { s = await h.state(); return s.projects.length > 0; }); return s.projects[0].name; };

test('project name: a later cd into a subfolder does not rename the project', async () => {
  const h = new Harness();
  const repo = path.join(h.dir, 'Repo'); fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
  h.transcript('sess-name-1', [line('sess-name-1', repo, 'hi'), line('sess-name-1', path.join(repo, 'src'), 'again')]);
  try { await h.start(); assert.equal(await nameOf(h), 'Repo'); } finally { await h.stop(); }
});

test('project name: a session started in a subfolder of a repo is named after the repo', async () => {
  const h = new Harness();
  const repo = path.join(h.dir, 'MyRepo'); fs.mkdirSync(path.join(repo, '.git'), { recursive: true }); fs.mkdirSync(path.join(repo, 'pkg', 'web'), { recursive: true });
  h.transcript('sess-name-2', [line('sess-name-2', path.join(repo, 'pkg', 'web'), 'hi')]);
  try { await h.start(); assert.equal(await nameOf(h), 'MyRepo'); } finally { await h.stop(); }
});

test('project name: a git worktree and a Claude Code worktree are named after their repository', async () => {
  const h = new Harness();
  const repo = path.join(h.dir, 'Main'), wt = path.join(h.dir, 'Main-feature'); fs.mkdirSync(path.join(repo, '.git', 'worktrees', 'Main-feature'), { recursive: true }); fs.mkdirSync(wt);
  fs.writeFileSync(path.join(wt, '.git'), 'gitdir: ' + path.join(repo, '.git', 'worktrees', 'Main-feature') + '\n');
  h.transcript('sess-name-3', [line('sess-name-3', wt, 'hi')]);
  try { await h.start(); assert.equal(await nameOf(h), 'Main'); } finally { await h.stop(); }
  const h2 = new Harness();
  h2.transcript('sess-name-4', [line('sess-name-4', path.join(h2.dir, 'Other', '.claude', 'worktrees', 'quick-fix'), 'hi')]);
  try { await h2.start(); assert.equal(await nameOf(h2), 'Other'); } finally { await h2.stop(); }
});
