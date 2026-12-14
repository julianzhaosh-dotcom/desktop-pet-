// Headless two-client test of the online duel server.
import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startDuelServer } from '../server/duel-server.mjs';
import { simulateDuel } from '../src/shared/combat.mjs';

function client(url, fighter) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const msgs = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      msgs.push(m);
      if (m.type === 'hello') ws.send(JSON.stringify({ type: 'queue', fighter }));
      if (m.type === 'match') { ws.close(); resolve({ match: m, msgs, receivedAt: Date.now() }); }
    });
    ws.on('error', reject);
    setTimeout(() => reject(new Error('timeout')), 5000).unref();
  });
}

test('two clients matchmake and receive the same seed and result', async () => {
  const wss = await startDuelServer({ port: 0, log: () => {}, startDelayMs: 1000 });
  const url = `ws://127.0.0.1:${wss.address().port}`;
  const [c1, c2] = await Promise.all([
    client(url, { name: 'Mochi', species: 'mochi', level: 6, equipped: { weapon: 'steel_sword' } }),
    client(url, { name: 'Lumi', species: 'lumi', level: 6, equipped: { head: 'wizard_hat' }, stats: { atk: 9999 } }),
  ]);
  const m1 = c1.match, m2 = c2.match;
  assert.equal(m1.matchId, m2.matchId);
  assert.equal(m1.seed, m2.seed);
  assert.equal(m1.startAt, m2.startAt);
  assert.deepEqual(m1.a, m2.a);
  assert.deepEqual(m1.b, m2.b);
  assert.notEqual(m1.you, m2.you);
  // Both clients replay locally and must agree with the server's verdict.
  const r1 = simulateDuel(m1.a, m1.b, m1.seed);
  const r2 = simulateDuel(m2.a, m2.b, m2.seed);
  assert.deepEqual(r1.events, r2.events);
  assert.equal(r1.winner, m1.winner);
  assert.equal(r1.events.length, m1.eventCount);
  // Cheated stats were discarded by the server.
  const lumi = m1.a.species === 'lumi' ? m1.a : m1.b;
  assert.ok(lumi.stats.atk < 100);
  // startAt is in the future so both can start the replay at the same moment.
  assert.ok(m1.startAt > c1.receivedAt - 50);
  await new Promise((r) => wss.close(r));
});

test('invalid fighters are rejected', async () => {
  const wss = await startDuelServer({ port: 0, log: () => {} });
  const url = `ws://127.0.0.1:${wss.address().port}`;
  const err = await new Promise((resolve) => {
    const ws = new WebSocket(url);
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.type === 'hello') ws.send(JSON.stringify({ type: 'queue', fighter: { species: 'dragon' } }));
      if (m.type === 'error') { ws.close(); resolve(m); }
    });
  });
  assert.equal(err.error, 'invalid fighter');
  await new Promise((r) => wss.close(r));
});

function collect(url, sendAfterHello) {
  const msgs = [];
  const ws = new WebSocket(url);
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    msgs.push(m);
    if (m.type === 'hello') sendAfterHello(ws, m);
  });
  const opened = new Promise((resolve, reject) => {
    ws.on('open', resolve);
    ws.on('error', reject);
    setTimeout(() => reject(new Error('open timeout')), 4000).unref();
  });
  const wait = (pred) => new Promise((res, rej) => {
    const start = Date.now();
    const tick = () => {
      const hit = msgs.find(pred);
      if (hit) return res({ match: hit, msgs, ws, receivedAt: Date.now() });
      if (Date.now() - start > 4000) return rej(new Error('wait timeout'));
      setTimeout(tick, 15);
    };
    tick();
  });
  return opened.then(() => ({ ws, msgs, wait }));
}

test('a join code pairs two friends and they receive the same fight', async () => {
  const wss = await startDuelServer({ port: 0, log: () => {}, startDelayMs: 800 });
  const url = `ws://127.0.0.1:${wss.address().port}`;
  const host = await collect(url, (ws) => ws.send(JSON.stringify({ type: 'create', fighter: { name: 'Mochi', species: 'mochi', level: 4, equipped: {} } })));
  const room = await host.wait((m) => m.type === 'room');
  assert.ok(room.match.code);
  const joiner = await collect(url, (ws) => ws.send(JSON.stringify({ type: 'join', code: room.match.code.toLowerCase(), fighter: { name: 'Lumi', species: 'lumi', level: 4, equipped: {} } })));
  const [m1, m2] = await Promise.all([
    host.wait((m) => m.type === 'match'),
    joiner.wait((m) => m.type === 'match'),
  ]);
  assert.equal(m1.match.matchId, m2.match.matchId);
  assert.equal(m1.match.seed, m2.match.seed);
  assert.notEqual(m1.match.you, m2.match.you);
  const r = simulateDuel(m1.match.a, m1.match.b, m1.match.seed);
  assert.equal(r.winner, m1.match.winner);
  host.ws.close(); joiner.ws.close();
  await new Promise((r) => wss.close(r));
});

test('an invalid join code is rejected', async () => {
  const wss = await startDuelServer({ port: 0, log: () => {} });
  const url = `ws://127.0.0.1:${wss.address().port}`;
  const c = await collect(url, (ws) => ws.send(JSON.stringify({ type: 'join', code: 'ZZZZ', fighter: { name: 'Mochi', species: 'mochi', level: 2, equipped: {} } })));
  const err = await c.wait((m) => m.type === 'error');
  assert.equal(err.match.error, 'room not found');
  c.ws.close();
  await new Promise((r) => wss.close(r));
});

test('a client can reconnect and replay a cached match', async () => {
  const wss = await startDuelServer({ port: 0, log: () => {}, startDelayMs: 5000, matchTtlMs: 60_000 });
  const url = `ws://127.0.0.1:${wss.address().port}`;
  const [c1, c2] = await Promise.all([
    new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.on('message', (raw) => {
        const m = JSON.parse(raw);
        if (m.type === 'hello') ws.send(JSON.stringify({ type: 'queue', fighter: { name: 'Mochi', species: 'mochi', level: 6, equipped: {} } }));
        if (m.type === 'match') { ws.close(); resolve(m); }
      });
      ws.on('error', reject);
    }),
    new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.on('message', (raw) => {
        const m = JSON.parse(raw);
        if (m.type === 'hello') ws.send(JSON.stringify({ type: 'queue', fighter: { name: 'Bamboo', species: 'bamboo', level: 6, equipped: {} } }));
        if (m.type === 'match') { ws.close(); resolve(m); }
      });
      ws.on('error', reject);
    }),
  ]);
  assert.equal(c1.matchId, c2.matchId);
  const replayed = await new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.type === 'hello') ws.send(JSON.stringify({ type: 'replay', matchId: c1.matchId, you: c1.you }));
      if (m.type === 'match') { ws.close(); resolve(m); }
      if (m.type === 'error') { ws.close(); reject(new Error(m.error)); }
    });
    ws.on('error', reject);
  });
  assert.equal(replayed.matchId, c1.matchId);
  assert.equal(replayed.seed, c1.seed);
  assert.equal(replayed.startAt, c1.startAt);
  assert.equal(replayed.you, c1.you);
  assert.equal(replayed.replay, true);
  await new Promise((r) => wss.close(r));
});
