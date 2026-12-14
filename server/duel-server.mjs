#!/usr/bin/env node
// Authoritative duel server: random queue, friend rooms (join codes), and short-lived replay cache.
// Clients:
//   {type:'queue', fighter}              -> FIFO matchmaking
//   {type:'create', fighter}             -> {type:'room', code}
//   {type:'join', code, fighter}         -> paired with the room host
//   {type:'replay', matchId}             -> resend a cached match (reconnect mid-replay)
//   {type:'cancel'} / {type:'ping'}
import { WebSocketServer } from 'ws';
import os from 'os';
import { simulateDuel, duelRewards, SIM_VERSION } from '../src/shared/combat.mjs';
import { makeFighter, SPECIES } from '../src/shared/pets.mjs';
import { randomSeed } from '../src/shared/rng.mjs';
import { makeJoinCode, normalizeJoinCode, isValidJoinCode } from '../src/shared/rooms.mjs';

export function lanAddresses(port) {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const n of list || []) {
      const family = n.family === 'IPv4' || n.family === 4;
      if (family && !n.internal) out.push(`ws://${n.address}:${port}`);
    }
  }
  return out;
}

const MATCH_TTL_MS = 5 * 60 * 1000;

export function startDuelServer({ port = 8787, host = '0.0.0.0', log = console.log, startDelayMs = 3500, matchTtlMs = MATCH_TTL_MS } = {}) {
  const wss = new WebSocketServer({ port, host });
  const queue = [];
  const rooms = new Map(); // code -> host ws
  const matches = new Map(); // matchId -> { payload, expires, players: {a,b ids} }
  let nextId = 1;
  let matchCount = 0;

  const send = (ws, msg) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); };
  const removeFromQueue = (ws) => { const i = queue.indexOf(ws); if (i >= 0) queue.splice(i, 1); };
  const releaseRoom = (ws) => {
    if (ws && ws.roomCode && rooms.get(ws.roomCode) === ws) {
      rooms.delete(ws.roomCode);
      ws.roomCode = null;
    }
  };
  const pruneMatches = () => {
    const now = Date.now();
    for (const [id, m] of matches) if (m.expires < now) matches.delete(id);
  };

  function validFighter(f) {
    if (!f || typeof f !== 'object' || !SPECIES[f.species]) return null;
    try { return makeFighter({ name: f.name, species: f.species, level: f.level, equipped: f.equipped || {}, stance: f.stance }); } catch { return null; }
  }

  function pair(p1, p2) {
    const seed = randomSeed();
    const result = simulateDuel(p1.fighter, p2.fighter, seed);
    const rewards = duelRewards(result, seed);
    const matchId = `m${Date.now().toString(36)}${(matchCount++).toString(36)}`;
    const startAt = Date.now() + startDelayMs;
    const base = {
      type: 'match', matchId, seed, simVersion: SIM_VERSION,
      a: p1.fighter, b: p2.fighter, winner: result.winner, rewards,
      serverNow: Date.now(), startAt, eventCount: result.events.length,
    };
    matches.set(matchId, { payload: base, expires: Date.now() + matchTtlMs, aId: p1.id, bId: p2.id });
    p1.matchId = matchId; p1.you = 'a';
    p2.matchId = matchId; p2.you = 'b';
    send(p1, { ...base, you: 'a' });
    send(p2, { ...base, you: 'b' });
    log(`[match ${matchId}] ${p1.fighter.name}(L${p1.fighter.level}) vs ${p2.fighter.name}(L${p2.fighter.level}) seed=${seed} winner=${result.winner}`);
    return base;
  }

  function tryMatch() {
    while (queue.length >= 2) {
      const p1 = queue.shift();
      const p2 = queue.shift();
      if (p1.readyState !== 1) { queue.unshift(p2); continue; }
      if (p2.readyState !== 1) { queue.unshift(p1); continue; }
      pair(p1, p2);
    }
  }

  function uniqueCode() {
    for (let i = 0; i < 40; i++) {
      const code = makeJoinCode();
      if (!rooms.has(code)) return code;
    }
    return makeJoinCode(Math.random, 5);
  }

  function sendHello(ws) {
    const addr = wss.address();
    const portNow = addr && addr.port;
    send(ws, {
      type: 'hello',
      id: ws.id,
      simVersion: SIM_VERSION,
      serverNow: Date.now(),
      online: wss.clients.size,
      port: portNow,
      urls: lanAddresses(portNow),
    });
  }

  wss.on('connection', (ws, req) => {
    ws.id = nextId++;
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    sendHello(ws);
    ws.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(String(raw).slice(0, 10000)); } catch { return send(ws, { type: 'error', error: 'bad json' }); }
      if (msg.type === 'queue') {
        const f = validFighter(msg.fighter);
        if (!f) return send(ws, { type: 'error', error: 'invalid fighter' });
        ws.fighter = f;
        releaseRoom(ws);
        removeFromQueue(ws);
        queue.push(ws);
        send(ws, { type: 'queued', position: queue.length, online: wss.clients.size });
        tryMatch();
      } else if (msg.type === 'create') {
        const f = validFighter(msg.fighter);
        if (!f) return send(ws, { type: 'error', error: 'invalid fighter' });
        ws.fighter = f;
        removeFromQueue(ws);
        releaseRoom(ws);
        const code = uniqueCode();
        ws.roomCode = code;
        rooms.set(code, ws);
        send(ws, { type: 'room', code, online: wss.clients.size });
      } else if (msg.type === 'join') {
        const f = validFighter(msg.fighter);
        if (!f) return send(ws, { type: 'error', error: 'invalid fighter' });
        const code = normalizeJoinCode(msg.code);
        if (!isValidJoinCode(code) && !rooms.has(code)) return send(ws, { type: 'error', error: 'invalid code' });
        const host = rooms.get(code);
        if (!host || host.readyState !== 1) {
          if (host) rooms.delete(code);
          return send(ws, { type: 'error', error: 'room not found' });
        }
        if (host === ws) return send(ws, { type: 'error', error: 'cannot join your own room' });
        ws.fighter = f;
        removeFromQueue(ws);
        releaseRoom(ws);
        rooms.delete(code);
        host.roomCode = null;
        pair(host, ws);
      } else if (msg.type === 'replay' || msg.type === 'rejoin') {
        pruneMatches();
        const rec = matches.get(msg.matchId);
        if (!rec) return send(ws, { type: 'error', error: 'match expired' });
        let you = msg.you;
        if (you !== 'a' && you !== 'b') {
          if (rec.aId === ws.id) you = 'a';
          else if (rec.bId === ws.id) you = 'b';
          else you = rec.payload.a && false;
        }
        // A reconnecting client gets a new ws.id, so allow an explicit `you` or fall back to the stored side.
        if (you !== 'a' && you !== 'b') {
          // If they remember the match but not the side, refuse rather than flip them.
          return send(ws, { type: 'error', error: 'unknown side' });
        }
        ws.matchId = rec.payload.matchId;
        ws.you = you;
        send(ws, { ...rec.payload, you, serverNow: Date.now(), type: 'match', replay: true });
      } else if (msg.type === 'cancel') {
        removeFromQueue(ws);
        releaseRoom(ws);
        send(ws, { type: 'cancelled' });
      } else if (msg.type === 'ping') {
        send(ws, { type: 'pong', t: msg.t, serverNow: Date.now() });
      }
    });
    ws.on('close', () => {
      removeFromQueue(ws);
      if (ws.roomCode && rooms.get(ws.roomCode) === ws) {
        rooms.delete(ws.roomCode);
      }
    });
  });

  const hb = setInterval(() => {
    pruneMatches();
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false; ws.ping();
    }
  }, 15000);
  wss.on('close', () => clearInterval(hb));

  return new Promise((resolve, reject) => {
    wss.on('error', reject);
    wss.on('listening', () => {
      const addr = wss.address();
      const urls = lanAddresses(addr.port);
      log(`Duel server listening on ws://${host}:${addr.port}` + (urls.length ? `  LAN: ${urls.join(', ')}` : ''));
      log('Friends can Create a room and share the 4-letter join code, or both click Find opponent.');
      resolve(wss);
    });
  });
}

const isMain = import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('duel-server.mjs');
if (isMain) {
  const port = parseInt(process.env.PORT || process.argv[2] || '8787', 10);
  startDuelServer({ port }).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
