'use strict';
// AskUserQuestion hold, then mirror: the question is held in the dashboard for the user setting "Question hold (seconds)"
// (default 60, 0..3600, read live from mcfactory-settings.json). Answered inside the window: allow + updatedInput as before.
// Window over unanswered: the hook returns an empty 200 (the terminal shows the form) and the card stays as a read-only
// mirror (answer endpoint 409) until the session moves on (transcript grows) or its process ends.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { Harness, wait, until } = require('./harness');

const QS = [{ question: 'Which colour?', header: 'Colour', multiSelect: false, options: [{ label: 'Red', description: '' }, { label: 'Blue', description: '' }] }];
const settle = (p, ms) => Promise.race([p, wait(ms).then(() => 'pending')]);
const h = new Harness();
let S, FILE, TR, dash;
const hdr = () => ({ 'x-chat-token': h.token });
const setHold = v => h.req('POST', '/api/settings', { headers: hdr(), body: { askHoldSec: v } });
const getHold = async () => (await h.req('GET', '/api/settings', { headers: hdr() })).json.askHoldSec;
const ask = () => h.req('POST', '/hook/pretool', { body: { session_id: S.sid, hook_event_name: 'PreToolUse', tool_name: 'AskUserQuestion', tool_input: { questions: QS } } });
const pending = async () => { const t = await h.task(S.sid); return t && t.ext ? t.ext.pending : 0; };
const meta = async () => {
  const ex = await h.stream('/api/ext/' + S.sid + '/stream?token=' + h.token);
  try { return await until(() => ex.of('meta')[0], 2000); } finally { ex.close(); }
};
const answerReq = (id, label) => h.req('POST', '/api/ext/' + S.sid + '/answer', { headers: hdr(), body: { id, behavior: 'allow', answers: { 'Which colour?': label } } });
const line = (type, text) => ({ type, sessionId: S.sid, cwd: h.dir, timestamp: new Date().toISOString(), message: { role: type, content: text } });
const open = async () => { dash = await h.stream('/api/stream?hours=24'); await until(() => dash.events.length, 3000); };
const closeDash = () => dash && dash.close();
const reset = async () => { // clear a leftover mirror card (the transcript grows = the session moved on)
  h.append(TR, [line('user', 'next ' + Math.random())]);
  await until(async () => (await pending()) === 0, 5000);
};

before(async () => {
  S = h.session(); // a live session, so the sweep does not see the process as gone
  TR = h.transcript(S.sid, [line('user', 'hello')]);
  await h.start([], { hook: true });
  FILE = path.join(h.dir, 'mcfactory-settings.json');
});
after(() => h.stop());

test('default is 60 seconds; a bad stored value falls back to 60', async () => {
  assert.equal(await getHold(), 60);
  for (const bad of ['abc', -5, 7200, 1.5, null, '', [], {}]) {
    fs.writeFileSync(FILE, JSON.stringify({ askHoldSec: bad }));
    assert.equal(await getHold(), 60, 'stored ' + JSON.stringify(bad));
  }
  fs.writeFileSync(FILE, '{ not json'); assert.equal(await getHold(), 60);
  fs.rmSync(FILE);
  assert.equal(await getHold(), 60);
});

test('POST /api/settings validates (0..3600, whole number) and needs the token', async () => {
  for (const bad of [-1, 3601, 2.5, 'x', null]) { const r = await setHold(bad); assert.equal(r.status, 400, JSON.stringify(bad)); }
  assert.equal((await h.req('POST', '/api/settings', { body: { askHoldSec: 5 } })).status, 403);
  assert.equal((await setHold(0)).json.askHoldSec, 0); assert.equal(await getHold(), 0);
  assert.equal((await setHold(3600)).json.askHoldSec, 3600);
  assert.equal((await setHold('15')).json.askHoldSec, 15);
  assert.equal(await getHold(), 15);
});

test('answered inside the window: allow + updatedInput, no release', async () => {
  await setHold(5); await open();
  const hook = ask();
  assert.ok(await until(async () => (await pending()) === 1, 3000));
  const m = await meta(); assert.equal(m.pending[0].released, false);
  const a = await answerReq(m.pending[0].id, 'Blue'); assert.equal(a.status, 200, a.body);
  const r = await settle(hook, 2000);
  const out = JSON.parse(r.body).hookSpecificOutput;
  assert.equal(out.permissionDecision, 'allow'); assert.deepEqual(out.updatedInput.answers, { 'Which colour?': 'Blue' });
  assert.equal(await pending(), 0);
  closeDash();
});

test('window ends unanswered: empty 200 to the hook, card stays as a read-only mirror', async () => {
  await setHold(1); await open();
  const t0 = Date.now(), hook = ask();
  assert.ok(await until(async () => (await pending()) === 1, 3000));
  const r = await settle(hook, 4000);
  assert.notEqual(r, 'pending', 'hook released at window end'); assert.equal(r.status, 200); assert.equal(r.body, '');
  assert.ok(Date.now() - t0 >= 900, 'held for about the window first');
  const m = await meta(); assert.equal(m.pending.length, 1, 'card still there'); assert.equal(m.pending[0].released, true);
  const a = await answerReq(m.pending[0].id, 'Red');
  assert.equal(a.status, 409); assert.match(a.json.error, /terminal/);
  await wait(1500); assert.equal(await pending(), 1, 'a mirror is not dropped by time');
  closeDash();
});

test('mirror clears once the session moves on (transcript grows)', async () => {
  assert.equal(await pending(), 1, 'mirror from the previous test');
  h.append(TR, [line('assistant', 'ok')]);
  assert.ok(await until(async () => (await pending()) === 0, 5000), 'card cleared');
});

test('mirror clears when the Claude process ends', async () => {
  await setHold(0); await open();
  assert.equal((await settle(ask(), 3000)).body, '');
  assert.ok(await until(async () => (await pending()) === 1, 3000));
  S.kill(); fs.rmSync(S.file, { force: true });
  assert.ok(await until(async () => (await pending()) === 0, 6000), 'card cleared');
  closeDash();
  S = h.session({ sid: S.sid }); // a new process for the same session, for the rest
  await wait(1500);
});

test('setting 0: released at once, mirrored', async () => {
  await reset(); await setHold(0); await open();
  const t0 = Date.now(), r = await settle(ask(), 3000);
  assert.notEqual(r, 'pending'); assert.equal(r.body, ''); assert.ok(Date.now() - t0 < 1500);
  const m = await meta(); assert.equal(m.pending.length, 1); assert.equal(m.pending[0].released, true);
  closeDash();
});

test('setting change applies live to the next question, no restart', async () => {
  await reset(); await setHold(60); await open();
  const slow = ask();
  assert.ok(await until(async () => (await pending()) === 1, 3000));
  assert.equal(await settle(slow, 1800), 'pending', 'held with 60 s');
  await setHold(1);
  const m = await meta(); assert.equal(m.pending[0].released, false, 'a question already held keeps its window');
  const a = await answerReq(m.pending[0].id, 'Red'); assert.equal(a.status, 200, a.body);
  await settle(slow, 2000);
  const t0 = Date.now(), r = await settle(ask(), 4000);
  assert.notEqual(r, 'pending', 'new window is 1 s'); assert.equal(r.body, ''); assert.ok(Date.now() - t0 < 3000);
  closeDash();
});

test('invalid stored value: the question is held 60 s, not released early', async () => {
  await reset(); fs.writeFileSync(FILE, JSON.stringify({ askHoldSec: 'soon' })); await open();
  const hook = ask();
  assert.ok(await until(async () => (await pending()) === 1, 3000));
  assert.equal(await settle(hook, 2500), 'pending');
  const m = await meta(); await answerReq(m.pending[0].id, 'Red'); await settle(hook, 2000);
  closeDash();
});

test('a released mirror does not count as needing you (held 0, no question need); a held question does', async () => {
  await reset(); await setHold(1); await open();
  const hook = ask();
  assert.ok(await until(async () => (await pending()) === 1, 3000));
  let t = await h.task(S.sid);
  assert.equal(t.ext.held, 1, 'held question counts'); assert.equal(t.needReason, 'question');
  assert.notEqual(await settle(hook, 4000), 'pending');
  t = await h.task(S.sid);
  assert.equal(t.ext.pending, 1, 'mirror card still listed'); assert.equal(t.ext.held, 0, 'but not held');
  assert.notEqual(t.needReason, 'question', 'released mirror is not a needs-you question');
  closeDash();
});
