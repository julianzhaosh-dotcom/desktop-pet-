// Panel UI (chat, cards, bag, shop, duel, tasks, settings) and first-run pet picker.
import * as THREE from '../../node_modules/three/build/three.module.js';
import { App, say, toast, addXp, feed, persist, refreshGear, changeStats, burst, addReminder, startTimer, scheduleReminders, spawnPet, floatFx, switchFriend, noteGearGain, petScreen } from './app.mjs';
import { buildPet } from './petModel.mjs';
import { SPECIES, SPECIES_IDS, xpToNext, computeStats, skillsFor, makeFighter, powerScore, STANCES, normalizeStance } from '../shared/pets.mjs';
import { GEAR, GEAR_BY_ID, FOOD_BY_ID, FOODS, RARITIES, SLOTS, SLOT_NAMES, SHOP, getItem } from '../shared/items.mjs';
import { drawCard, drawsLeft, DRAWS_PER_DAY, dayKey } from '../shared/cards.mjs';
import { parseTask, offlineReply, systemPrompt, fmtDuration, parseActionTag, buildChatContext } from '../shared/chatbot.mjs';
import { ownedFoods, resolveChatGive } from '../shared/give.mjs';
import { createRng } from '../shared/rng.mjs';
import { startLocalDuel, onlineDuel } from './duel.mjs';
import { iconHTML, petPortrait } from './thumbs.mjs';
import { playSfx, applySoundSettings } from './sound.mjs';
import { noteEvent, updateCoach } from './app.mjs';
import { questView, careLabel } from '../shared/quests.mjs';
import { collectionView, titleText, setStyleTitle, setStyleColorway, toggleIdleBit } from '../shared/collection.mjs';
import {
  createChoices, applyCustomize, colorwayOptionsFor, lookOptionsFor, speciesDefaultLook,
} from '../shared/customize.mjs';
import { PART_KEYS } from '../shared/parts.mjs';
import { rosterList } from '../shared/roster.mjs';
import { unequipFromOthers } from '../shared/roster.mjs';
import { normalizeHome, homeLabel, HOME_KINDS } from '../shared/home.mjs';
import { summarizeDisplays } from '../shared/displays.mjs';
import { normalizeJoinCode, isValidJoinCode } from '../shared/rooms.mjs';

const panel = document.getElementById('panel');
let currentTab = 'chat';
let selectedItem = null;
let typing = false;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));


// ---------------- pet right-click give menu ----------------
const petMenu = document.getElementById('petMenu');
export function hidePetMenu() {
  if (petMenu) petMenu.classList.add('hidden');
}
export function showPetMenu(x, y) {
  if (!petMenu) return;
  const inv = (App.save && App.save.inventory) || {};
  const foods = ownedFoods(inv);
  const rows = [];
  rows.push('<div class="pm-title">Give a snack</div>');
  if (!foods.length) {
    rows.push('<div class="pm-empty">No snacks yet — open Bag or Shop.</div>');
  } else {
    for (const f of foods) {
      rows.push(`<button type="button" data-pm-give="${f.id}"><span class="ic">${f.icon}</span>Give ${esc(f.name)}${f.qty > 1 ? ` ×${f.qty}` : ''}</button>`);
    }
  }
  rows.push('<div class="pm-sep"></div>');
  rows.push('<button type="button" data-pm-bag"><span class="ic">🎒</span>Bag &amp; Gear</button>');
  rows.push('<button type="button" data-pm-panel"><span class="ic">💬</span>Open menu</button>');
  petMenu.innerHTML = rows.join('');
  petMenu.classList.remove('hidden');
  const pad = 8;
  const w = petMenu.offsetWidth || 220;
  const h = petMenu.offsetHeight || 160;
  const left = Math.max(pad, Math.min(window.innerWidth - w - pad, x));
  const top = Math.max(pad, Math.min(window.innerHeight - h - pad, y));
  petMenu.style.left = `${left}px`;
  petMenu.style.top = `${top}px`;
  petMenu.querySelectorAll('[data-pm-give]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const id = btn.dataset.pmGive;
      hidePetMenu();
      if (feed(id)) {
        toast(`Gave ${FOOD_BY_ID[id].icon} ${FOOD_BY_ID[id].name}`);
        if (isPanelOpen() && currentTab === 'bag') renderPanel();
      }
    };
  });
  const bagBtn = petMenu.querySelector('[data-pm-bag]');
  if (bagBtn) bagBtn.onclick = (e) => { e.stopPropagation(); hidePetMenu(); openPanel('bag'); };
  const panelBtn = petMenu.querySelector('[data-pm-panel]');
  if (panelBtn) panelBtn.onclick = (e) => { e.stopPropagation(); hidePetMenu(); openPanel(); };
}

export function initUI() {
  document.addEventListener('pointerdown', (e) => {
    if (petMenu && !petMenu.classList.contains('hidden') && !petMenu.contains(e.target)) hidePetMenu();
  });
}
export function isPanelOpen() { return !panel.classList.contains('hidden'); }

export function openPanel(tab) {
  hidePetMenu();
  if (tab) currentTab = tab;
  panel.classList.remove('hidden');
  positionPanel();
  App.brain.paused = true;
  if (['walk', 'run', 'play'].includes(App.brain.state)) App.brain.set('sit', 4);
  playSfx('ui');
  noteEvent('panel');
  updateCoach();
  renderPanel();
  App.api.focus();
}
export function closePanel() {
  panel.classList.add('hidden');
  App.brain.paused = false;
  App.api.setIgnore(true);
}
export function openTab(tab) { currentTab = tab; selectedItem = null; playSfx('ui'); renderPanel(); }

function positionPanel() {
  const W = window.innerWidth, H = window.innerHeight;
  const pw = 400, ph = Math.min(640, H - 20);
  panel.style.height = `${ph}px`;
  const S = App.scale || 60;
  const p = (App.brain && typeof petScreen === 'function') ? petScreen() : { x: W * 0.5, y: H * 0.7 };
  const x = p.x, y = p.y;
  let left = x > W / 2 ? x - pw - S * 1.6 : x + S * 1.6;
  if (left < 10 || left + pw > W - 10) left = Math.max(10, Math.min(W - pw - 10, W / 2 - pw / 2));
  const top = Math.max(10, Math.min(H - ph - 10, y - ph + 40));
  panel.style.left = `${left}px`;
  panel.style.top = `${top}px`;
}

const TABS = [
  ['chat', '💬', 'Chat'], ['cards', '🃏', 'Cards'], ['bag', '🎒', 'Bag'], ['shop', '🛍️', 'Shop'], ['duel', '⚔️', 'Duel'], ['album', '📦', 'Album'], ['tasks', '✅', 'Tasks'], ['settings', '⚙️', 'More'],
];

let lastSoftRender = 0;
export function refreshPanel(soft = false) {
  if (!isPanelOpen()) return;
  if (soft || currentTab === 'cards' || currentTab === 'chat') { renderHeader(); return; }
  const active = document.activeElement;
  if (active && active.tagName === 'INPUT' && panel.contains(active)) { renderHeader(); return; } // don't clobber typing
  renderPanel();
}

function statBar(label, icon, v, color) {
  return `<div class="stat">${icon} ${label} <span style="float:right;color:var(--muted)">${Math.round(v)}</span><div class="bar"><div style="width:${v}%;background:${color}"></div></div></div>`;
}

function headerHTML() {
  const s = App.save, p = s.pet, sp = SPECIES[p.species];
  const need = xpToNext(p.level);
  return `<button class="close" data-act="close" title="Close">✕</button>
    <div class="title"><div class="avatar ${p.species}">${(() => { const u = petPortrait(p.species, s.equipped); return u ? `<img src="${u}" alt=""/>` : sp.emoji; })()}</div>
      <div><div class="name">${esc(p.name)} <span style="font-size:12px;color:var(--accent);">Lv.${p.level}</span></div><div class="sub">${esc(titleText(s, sp.title))}</div></div>
      <div class="coins" title="Coins">🪙 ${s.coins}</div>
      ${albumChipHTML()}${goalsChipHTML()}</div>
    <div class="xpbar"><div style="width:${Math.min(100, (p.xp / need) * 100)}%"></div></div>
    <div class="xplabel"><span>XP ${p.xp} / ${need}</span><span>${need - p.xp} to Lv.${p.level + 1}</span></div>
    <div class="stats">${statBar('Hunger', '🍖', p.stats.hunger, '#ff9a6b')}${statBar('Energy', '⚡', p.stats.energy, '#ffcf33')}${statBar('Happy', '💖', p.stats.happy, '#ff7aa8')}</div>`;
}
function renderHeader() { const h = panel.querySelector('.ph'); if (h) h.innerHTML = headerHTML(); }

function goalsChipHTML() {
  const v = questView(App.save);
  return `<button type="button" class="goals-chip ${v.allDone ? 'done' : ''}" data-tab="goals" title="Daily goals">🎯 ${v.completed}/${v.total}</button>`;
}
function albumChipHTML() {
  const v = collectionView(App.save);
  return `<button type="button" class="album-chip" data-tab="album" title="Collection album">📦 ${v.found}/${v.total}</button>`;
}

function goalsStripHTML() {
  const v = questView(App.save);
  return `<div class="goals-strip">${v.items.map((i) => `<button type="button" class="goal ${i.done ? 'done' : ''}" data-tab="goals" title="${i.title} (${Math.min(i.progress, i.target)}/${i.target})">${i.icon}</button>`).join('')}<button type="button" class="goals-more" data-tab="goals">Today ${v.completed}/${v.total}${v.allDone ? ' 🌟' : ''}</button></div>`;
}

function renderPanel() {
  const left = drawsLeft(App.save.cards);
  const body = { chat: renderChat, cards: renderCards, bag: renderBag, shop: renderShop, duel: renderDuel, album: renderAlbum, tasks: renderTasks, settings: renderSettings, goals: renderGoals }[currentTab];
  panel.innerHTML = `<div class="ph">${headerHTML()}</div>
    <div class="tabs">${TABS.map(([id, ic, nm]) => `<button class="tab ${id === currentTab ? 'active' : ''}" data-tab="${id}"><span>${ic}</span>${nm}${id === 'cards' && left ? `<em class="badge">${left}</em>` : ''}</button>`).join('')}</div>
    ${currentTab === 'goals' || currentTab === 'album' ? '' : goalsStripHTML()}
    <div class="pb" id="pb"></div>`;
  const pb = panel.querySelector('#pb');
  if (body) body(pb);
}

function renderGoals(pb) {
  const v = questView(App.save);
  const care = careLabel(App.save.pet.stats);
  pb.innerHTML = `<h3 style="margin:0 0 4px">Today's goals</h3>
    <div class="muted" style="margin-bottom:10px">A rotating set of five. They reset at midnight. Care: <b>${care}</b>${care === 'Loved' ? ' · +15% XP while well loved' : ' · keep hunger, energy and happiness up for a small XP bonus'}</div>
    ${v.items.map((i) => `<div class="quest ${i.done ? 'done' : ''}"><div class="qi">${i.icon}</div><div class="qb"><div class="qn">${i.title}${i.done ? ' ✓' : ''}</div><div class="qbar"><div style="width:${Math.min(100, (i.progress / i.target) * 100)}%"></div></div><div class="qm">${Math.min(i.progress, i.target)} / ${i.target} · +🪙${i.coins} +⭐${i.xp}</div></div></div>`).join('')}
    <div class="quest-bonus">${v.allDone ? `🌟 All done! Bonus +🪙${v.bonus.coins} +⭐${v.bonus.xp} claimed.` : `Bonus when all are done: +🪙${v.bonus.coins} +⭐${v.bonus.xp}`}</div>`;
}

function renderAlbum(pb) {
  const v = collectionView(App.save);
  const gearCells = v.gear.map((g) => `<div class="album-item ${g.found ? 'found' : 'locked'}" title="${g.found ? esc(g.name) : 'Not found yet'}"><div class="ic">${iconHTML(g)}</div><div class="nm">${g.found ? esc(g.name) : '???'}</div></div>`).join('');
  const titles = v.titles.map((t) => {
    const label = t.speciesTitle ? (SPECIES[App.save.pet.species].title) : t.name;
    const on = v.style.title === t.id;
    return `<button type="button" class="style-chip ${on ? 'on' : ''} ${t.unlocked ? '' : 'locked'}" data-title="${t.id}" ${t.unlocked ? '' : 'disabled'}>${esc(label)}${t.unlocked ? '' : ' 🔒'}</button>`;
  }).join('');
  const colorways = v.colorways.map((c) => `<button type="button" class="swatch ${v.style.colorway === c.id ? 'on' : ''} ${c.unlocked ? '' : 'locked'}" data-colorway="${c.id}" style="background:${c.tint}" title="${esc(c.name)}${c.unlocked ? '' : ' — keep playing to unlock'}" ${c.unlocked ? '' : 'disabled'}><span>${esc(c.name)}</span></button>`).join('');
  const bits = v.idleBits.map((b) => {
    const on = v.style.idleBits.includes(b.id);
    return `<label class="idle-bit ${b.unlocked ? '' : 'locked'}" title="${esc(b.hint)}"><input type="checkbox" data-idle="${b.id}" ${on ? 'checked' : ''} ${b.unlocked ? '' : 'disabled'}/> ${esc(b.name)}${b.unlocked ? '' : ' 🔒'}</label>`;
  }).join('');
  pb.classList.add('album-tight');
  pb.innerHTML = `<h3 style="margin:0 0 2px">Collection</h3>
    <div class="album-count">${v.label}</div>
    <div class="muted" style="margin-bottom:4px">Looks unlock by playing — never for sale.</div>
    <div class="section" style="margin-top:4px">Titles</div>
    <div class="style-row">${titles}</div>
    <div class="section">Colorways</div>
    <div class="swatches">${colorways}</div>
    <div class="section">Idle bits</div>
    <div class="idle-bits">${bits}</div>
    <div class="section">Gear</div>
    <div class="album-grid">${gearCells}</div>`;
  pb.querySelectorAll('[data-title]').forEach((el) => (el.onclick = () => {
    if (setStyleTitle(App.save, el.dataset.title)) { persist(); renderPanel(); }
  }));
  pb.querySelectorAll('[data-colorway]').forEach((el) => (el.onclick = () => {
    if (setStyleColorway(App.save, el.dataset.colorway)) { spawnPet(); persist(); renderPanel(); }
  }));
  pb.querySelectorAll('[data-idle]').forEach((el) => (el.onchange = () => {
    if (toggleIdleBit(App.save, el.dataset.idle, el.checked)) { spawnPet(); persist(); renderPanel(); }
  }));
}

panel.addEventListener('click', (e) => {
  if (e.target.closest('button, .tab, .item, .slot')) playSfx('ui');
  const tab = e.target.closest('[data-tab]');
  if (tab) { openTab(tab.dataset.tab); return; }
  const act = e.target.closest('[data-act]');
  if (act && act.dataset.act === 'close') closePanel();
});

// ---------------- chat ----------------
function chatHTML() {
  const log = App.save.chatLog.slice(-60);
  if (!log.length) return `<div class="msg sys">Say hi to ${esc(App.save.pet.name)}! Try "help" to see what I can do.</div>`;
  return log.map((m) => `<div class="msg ${m.from}">${esc(m.text)}</div>`).join('');
}
function renderChat(pb) {
  pb.style.padding = '10px 14px';
  pb.innerHTML = `<div class="chat"><div class="msgs" id="msgs">${chatHTML()}${typing ? '<div class="typing">typing…</div>' : ''}</div>
    <div class="quick">${['Hi!', 'How are you?', 'Tell me a joke', 'Remind me in 10 min to stretch', 'Pomodoro', 'My todos'].map((q) => `<button data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    <div class="chatin"><input id="chatInput" placeholder="Talk to ${esc(App.save.pet.name)}…" maxlength="400" autocomplete="off"/><button class="btn" id="sendBtn">Send</button></div></div>`;
  const msgs = pb.querySelector('#msgs'); msgs.scrollTop = msgs.scrollHeight;
  const input = pb.querySelector('#chatInput');
  const send = () => { const v = input.value.trim(); if (!v) return; input.value = ''; handleChat(v); };
  pb.querySelector('#sendBtn').onclick = send;
  input.onkeydown = (e) => { if (e.key === 'Enter') send(); };
  pb.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => handleChat(b.dataset.q)));
  setTimeout(() => input.focus(), 30);
}
function pushMsg(from, text) {
  App.save.chatLog.push({ from, text, t: Date.now() });
  if (App.save.chatLog.length > 200) App.save.chatLog = App.save.chatLog.slice(-200);
  if (isPanelOpen() && currentTab === 'chat') {
    const msgs = panel.querySelector('#msgs');
    if (msgs) {
      msgs.querySelector('.typing')?.remove();
      msgs.querySelector('.msg.sys:only-child')?.remove();
      const d = document.createElement('div'); d.className = `msg ${from}`; d.textContent = text; msgs.appendChild(d);
      if (typing) { const t = document.createElement('div'); t.className = 'typing'; t.textContent = 'typing…'; msgs.appendChild(t); }
      msgs.scrollTop = msgs.scrollHeight;
    }
  }
}
let chatXp = { day: '', xp: 0 };
function chatXpGrant(n) {
  const d = dayKey();
  if (chatXp.day !== d) chatXp = { day: d, xp: 0 };
  const g = Math.max(0, Math.min(n, 80 - chatXp.xp));
  chatXp.xp += g;
  if (g) addXp(g);
}
function petSays(text, action) {
  pushMsg('pet', text);
  say(text.length > 160 ? text.slice(0, 157) + '…' : text, 4500);
  if (action) App.brain.react(action);
  persist();
}

export async function handleChat(text) {
  pushMsg('me', text);
  noteEvent('chat');
  const s = App.save;
  const ctx = buildChatContext(s);
  // Give / feed snacks from chat ("give him an apple", "feed you", …)
  const give = resolveChatGive(text, s.inventory || {});
  if (give.handled) {
    if (give.fed && feed(give.foodId)) {
      const f = give.food || FOOD_BY_ID[give.foodId];
      petSays(`*munch* ${f.icon} Thanks for the ${f.name}!`, 'eat');
      chatXpGrant(1);
      refreshPanel();
      return;
    }
    petSays(give.message || 'I can’t find that snack in my Bag. Open Bag & Gear! 🎒', 'tilt');
    return;
  }
  const task = parseTask(text);
  if (task) {
    const r = runTask(task);
    petSays(r.text, r.action || 'nod');
    if (r.xp) addXp(r.xp);
    return;
  }
  const useLlm = !!(s.settings.apiKey || App.info.envLlm);
  if (useLlm) {
    typing = true; pushMsg('sys', '…'); App.save.chatLog.pop(); // just shows typing indicator
    const hist = s.chatLog.slice(-10).filter((m) => m.from !== 'sys').map((m) => ({ role: m.from === 'me' ? 'user' : 'assistant', content: m.text }));
    const res = await App.api.llmChat([{ role: 'system', content: systemPrompt(ctx) }, ...hist], s.settings);
    typing = false;
    if (res && res.text) {
      const tagged = parseActionTag(res.text);
      petSays(tagged.text || '...', tagged.action || 'tilt');
      changeStats({ happy: 2 });
      chatXpGrant(3);
      return;
    }
    if (res && res.error && res.error !== 'no-key') pushMsg('sys', `AI brain offline (${res.error.slice(0, 80)}). Using my built-in brain.`);
  }
  const r = offlineReply(text, ctx);
  setTimeout(() => {
    petSays(r.text, r.action);
    if (r.happy) changeStats({ happy: r.happy });
    chatXpGrant(r.xp || 1);
  }, 350 + Math.random() * 400);
}

function runTask(task) {
  const s = App.save;
  switch (task.kind) {
    case 'reminder': {
      addReminder(task.ms, task.what);
      noteEvent('helper');
      return { text: `Got it! I'll remind you to "${task.what}" in ${fmtDuration(task.ms)}. ⏰`, xp: 5, action: 'nod' };
    }
    case 'need_time': return { text: `Sure! When should I ${task.what === 'timer' ? 'ring the timer' : `remind you to "${task.what}"`}? Try "${task.what === 'timer' ? 'timer 10 min' : `remind me in 15 minutes to ${task.what || 'stretch'}`}".`, action: 'tilt' };
    case 'timer': startTimer(task.ms, task.label); noteEvent('helper'); return { text: `${task.label} started for ${fmtDuration(task.ms)}! I'll keep watch. ⏱️`, xp: 5, action: 'nod' };
    case 'timer_cancel': s.timer = null; persist(); return { text: 'Timer cancelled!', action: 'sit' };
    case 'todo_add': s.todos.push({ text: task.text.slice(0, 120), done: false, t: Date.now() }); persist(); noteEvent('helper'); return { text: `Added to your list: "${task.text}" 📝 (${s.todos.filter((t) => !t.done).length} open)`, xp: 3, action: 'nod' };
    case 'todo_list': {
      if (!s.todos.length) return { text: 'Your todo list is empty! Add one with "todo buy milk". ✨', action: 'tilt' };
      return { text: 'Your todos:\n' + s.todos.map((t, i) => `${i + 1}. ${t.done ? '✅' : '⬜'} ${t.text}`).join('\n'), xp: 1, action: 'sit' };
    }
    case 'todo_done': {
      const t = s.todos[task.index - 1];
      if (!t) return { text: `Hmm, I can't find todo #${task.index}.`, action: 'tilt' };
      t.done = true; persist(); noteEvent('helper'); burst(['✅', '⭐'], 4);
      return { text: `Yay! "${t.text}" is done! Proud of you! 🎉`, xp: 8, action: 'happy' };
    }
    case 'todo_clear': s.todos = s.todos.filter((t) => !t.done); persist(); return { text: 'Cleared all finished todos! ✨', xp: 1, action: 'nod' };
    case 'time': return { text: `It's ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}! ⏰`, xp: 1, action: 'tilt' };
    case 'date': return { text: `Today is ${new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}! 📅`, xp: 1, action: 'tilt' };
    case 'math': return { text: `${task.expr} = ${task.value} 🧮 Easy peasy!`, xp: 2, action: 'nod' };
  }
  return { text: '?' };
}

// ---------------- cards ----------------
let lastCard = null;
function rewardDesc(card) {
  if (card.type === 'gear') { const g = GEAR_BY_ID[card.itemId]; return `${SLOT_NAMES[g.slot]} · ${statText(g.stats)}`; }
  if (card.type === 'food') { const f = FOOD_BY_ID[card.itemId]; return `Food x${card.qty} · +${f.hunger} hunger`; }
  if (card.type === 'xp') return 'Experience for your pet';
  return 'Spend them in the shop';
}
function renderCards(pb) {
  const left = drawsLeft(App.save.cards);
  const hist = (App.save.cards && App.save.cards.day === dayKey()) ? App.save.cards.history : [];
  pb.innerHTML = `<div class="cards-top"><div><h3 style="margin:0">Daily Free Cards</h3><div class="muted">${left} of ${DRAWS_PER_DAY} draws left today · resets at midnight</div></div>
      <div class="pips">${Array.from({ length: DRAWS_PER_DAY }, (_, i) => `<div class="pip ${i >= left ? 'used' : ''}"></div>`).join('')}</div></div>
    <div class="card-stage"><div class="card" id="card"><div class="face back">🎴</div><div class="face front"></div></div></div>
    <div style="text-align:center"><button class="btn purple" id="drawBtn" ${left ? '' : 'disabled'}>${left ? 'Draw a card ✨' : 'Come back tomorrow!'}</button></div>
    <div class="section" style="text-align:center">Today's pulls</div>
    <div class="card-hist">${hist.map((c) => `<div class="mini" style="--rc:${RARITIES[c.rarity].color}" title="${esc(c.name)}">${iconHTML(c)}</div>`).join('') || '<span class="muted">No cards yet today</span>'}</div>`;
  const card = pb.querySelector('#card');
  const btn = pb.querySelector('#drawBtn');
  const doDraw = () => {
    if (card.classList.contains('flipped')) { renderCards(pb); return; }
    const res = drawCard(App.save, { addXpFn: (amt) => { setTimeout(() => addXp(amt), 800); return 0; } });
    if (res.error) { toast(res.error); return; }
    lastCard = res.card;
    playSfx((res.card.rarity === 'legendary' || res.card.rarity === 'epic') ? 'rare' : 'card');
    noteEvent('draw');
    if (res.card.type === 'gear') noteGearGain(res.card.itemId);
    const c = res.card, rc = RARITIES[c.rarity].color;
    const front = card.querySelector('.front');
    front.style.setProperty('--rc', rc);
    front.innerHTML = `<div class="ic">${iconHTML(c)}</div><div class="nm">${esc(c.name)}${c.qty > 1 ? ` x${c.qty}` : ''}</div><div class="rr">${RARITIES[c.rarity].name}</div><div class="ds">${esc(rewardDesc(c))}</div>`;
    card.classList.add('flipped');
    if (c.rarity === 'legendary' || c.rarity === 'epic') card.classList.add(`glow-${c.rarity}`);
    btn.textContent = res.left ? 'Next card →' : 'All done for today!';
    const ml = pb.querySelector('.cards-top .muted'); if (ml) ml.textContent = `${res.left} of ${DRAWS_PER_DAY} draws left today · resets at midnight`;
    btn.disabled = false;
    btn.onclick = () => renderCards(pb);
    setTimeout(() => {
      App.brain.react(c.rarity === 'common' ? 'tilt' : 'excited');
      say(c.rarity === 'legendary' ? `WOW! A LEGENDARY ${c.name}!!! ✨✨✨` : c.rarity === 'epic' ? `Ooh, an epic ${c.name}!` : `We got ${c.name}!`, 3000);
      if (c.rarity !== 'common') burst(['✨', '⭐'], c.rarity === 'legendary' ? 10 : 5);
      renderHeader();
      const pipEls = pb.querySelectorAll('.pip'); pipEls.forEach((p, i) => p.classList.toggle('used', i >= res.left));
    }, 650);
    persist();
  };
  card.onclick = doDraw;
  btn.onclick = doDraw;
}

// ---------------- bag ----------------
function statText(st) {
  const names = { atk: 'ATK', def: 'DEF', hp: 'HP', spd: 'SPD', crit: 'CRIT' };
  return Object.entries(st).filter(([, v]) => v).map(([k, v]) => `${v > 0 ? '+' : ''}${Math.round(v)} ${names[k]}${k === 'crit' ? '%' : ''}`).join(' ');
}
function renderBag(pb) {
  const s = App.save;
  const inv = s.inventory;
  const gearIds = Object.keys(inv).filter((id) => GEAR_BY_ID[id]).sort((a, b) => order(GEAR_BY_ID[b]) - order(GEAR_BY_ID[a]));
  const foodIds = Object.keys(inv).filter((id) => FOOD_BY_ID[id]);
  const equippedIds = new Set(Object.values(s.equipped));
  pb.innerHTML = `<div class="section" style="margin-top:0">Equipped</div>
    <div class="slots">${SLOTS.map((sl) => { const g = GEAR_BY_ID[s.equipped[sl]]; return `<div class="slot ${g ? 'filled' : ''}" style="--rc:${g ? RARITIES[g.rarity].color : ''}" data-slot="${sl}" title="${g ? esc(g.name) : SLOT_NAMES[sl]}">${g ? iconHTML(g) : '<span style="opacity:.25">＋</span>'}<small>${SLOT_NAMES[sl]}</small></div>`; }).join('')}</div>
    <div class="muted powerline">⚡ Power <b>${powerScore(makeFighter({ ...s.pet, equipped: s.equipped }))}</b> · ${statText(computeStats(s.pet.species, s.pet.level, s.equipped)).replace(/\+/g, '')}</div>
    <div class="section">Food (${foodIds.reduce((a, id) => a + inv[id], 0)})</div>
    <div class="grid">${foodIds.map((id) => itemCell(id, inv[id], false)).join('') || '<span class="muted" style="grid-column:span 4">No food. Draw cards or visit the shop!</span>'}</div>
    <div class="section">Gear (${gearIds.length})</div>
    <div class="grid">${gearIds.map((id) => itemCell(id, inv[id], equippedIds.has(id))).join('') || '<span class="muted" style="grid-column:span 4">No gear yet.</span>'}</div>
    <div id="detail"></div>`;
  pb.querySelectorAll('[data-give]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const id = btn.dataset.give;
      if (feed(id)) {
        toast(`Gave ${FOOD_BY_ID[id].icon} ${FOOD_BY_ID[id].name}`);
        if (!s.inventory[id]) selectedItem = null;
        renderPanel();
      }
    };
  });
  pb.querySelectorAll('[data-equip]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const id = btn.dataset.equip;
      const on = btn.dataset.on === '1';
      equip(id, on);
      renderBag(pb);
    };
  });
  pb.querySelectorAll('[data-item]').forEach((el) => (el.onclick = () => { selectedItem = el.dataset.item; showDetail(pb); }));
  pb.querySelectorAll('[data-slot]').forEach((el) => (el.onclick = () => { const id = s.equipped[el.dataset.slot]; if (id) { selectedItem = id; showDetail(pb); } }));
  if (selectedItem && inv[selectedItem]) showDetail(pb);
}
const order = (g) => ['common', 'rare', 'epic', 'legendary'].indexOf(g.rarity);
function itemCell(id, qty, eq) {
  const it = getItem(id);
  const isFood = !!FOOD_BY_ID[id];
  const isGear = !!GEAR_BY_ID[id];
  const action = isFood
    ? `<button type="button" class="btn small give-btn" data-give="${id}">Give</button>`
    : isGear
      ? `<button type="button" class="btn small ${eq ? 'secondary' : 'green'} eq-btn" data-equip="${id}" data-on="${eq ? '0' : '1'}">${eq ? 'Unequip' : 'Equip'}</button>`
      : '';
  return `<div class="item ${eq ? 'equipped' : ''}" data-item="${id}" style="--rc:${RARITIES[it.rarity].color}">
    <div class="ic">${iconHTML(it)}</div>
    <div class="nm">${esc(it.name)}</div>
    ${qty > 1 ? `<div class="qty">x${qty}</div>` : ''}
    ${action}
  </div>`;
}
function showDetail(pb) {
  const d = pb.querySelector('#detail');
  const id = selectedItem; const it = getItem(id); const s = App.save;
  if (!it) { d.innerHTML = ''; return; }
  const isGear = !!GEAR_BY_ID[id];
  const eq = isGear && s.equipped[it.slot] === id;
  d.innerHTML = `<div class="detail"><div class="row"><div class="big">${iconHTML(it)}</div><div style="flex:1"><b>${esc(it.name)}</b> <span style="color:${RARITIES[it.rarity].color};font-weight:800;font-size:11px">${RARITIES[it.rarity].name.toUpperCase()}</span>
    <div class="statline">${isGear ? `${SLOT_NAMES[it.slot]} · ${statText(it.stats)}` : `+${it.hunger} hunger · +${it.happy} happy${it.energy ? ` · +${it.energy} energy` : ''} · +${it.xp} XP`}</div></div>
    ${isGear ? `<button class="btn ${eq ? 'secondary' : 'green'}" id="eqBtn">${eq ? 'Unequip' : 'Equip'}</button>` : `<button class="btn" id="feedBtn">Give ${esc(it.name)}</button>`}</div></div>`;
  if (isGear) d.querySelector('#eqBtn').onclick = () => { equip(id, !eq); renderBag(pb); };
  else d.querySelector('#feedBtn').onclick = () => { feed(id); if (!s.inventory[id]) selectedItem = null; renderPanel(); };
}
export function equip(id, on = true) {
  const g = GEAR_BY_ID[id]; const s = App.save;
  if (!g || !s.inventory[id]) return;
  if (on) {
    s.equipped[g.slot] = id;
    unequipFromOthers(s, id, s.pet && s.pet.species);
  } else delete s.equipped[g.slot];
  refreshGear();
  if (on) { playSfx('equip'); App.brain.react('excited'); say(`Look at my ${g.name}! ${g.icon}`, 2500); burst(['✨'], 3); }
  persist();
}

// ---------------- shop (in-game coins only) ----------------
function renderShop(pb) {
  const s = App.save;
  pb.innerHTML = `<h3>Pet Shop</h3><div class="muted" style="margin-bottom:10px">Spend coins earned from cards and duels. You have <b>🪙 ${s.coins}</b>.</div>
    <div class="grid" style="grid-template-columns:repeat(2,1fr)">${SHOP.map((it) => {
      const item = getItem(it.id) || it;
      const rc = item.rarity ? RARITIES[item.rarity].color : '#f5a623';
      return `<div class="item" style="--rc:${rc};padding:12px"><div class="ic">${iconHTML(item)}</div><div class="nm">${esc(item.name || it.name)}</div><div class="muted" style="font-size:10.5px;min-height:14px">${esc(it.desc || (item.hunger ? `+${item.hunger} hunger` : ''))}</div><button class="btn small" data-buy="${it.id}" ${s.coins < it.price ? 'disabled' : ''} style="margin-top:6px">🪙 ${it.price}</button></div>`;
    }).join('')}</div>`;
  pb.querySelectorAll('[data-buy]').forEach((b) => (b.onclick = () => buy(b.dataset.buy, pb)));
}
function buy(id, pb) {
  const s = App.save; const entry = SHOP.find((x) => x.id === id);
  if (!entry || s.coins < entry.price) return;
  s.coins -= entry.price;
  if (id === 'capsule') {
    const rng = createRng(`${s.seed}|capsule|${Date.now()}`);
    const rarity = rng.weighted([['common', 50], ['rare', 33], ['epic', 13], ['legendary', 4]]);
    const g = rng.pick(GEAR.filter((x) => x.rarity === rarity));
    s.inventory[g.id] = (s.inventory[g.id] || 0) + 1;
    noteGearGain(g.id);
    toast(`🎁 Capsule: ${g.icon} ${g.name} (${RARITIES[rarity].name})!`);
    say(`A ${g.name}! Can I wear it?!`, 2500); App.brain.react('excited');
  } else {
    s.inventory[id] = (s.inventory[id] || 0) + 1;
    toast(`Bought ${getItem(id).icon} ${getItem(id).name}`);
  }
  persist(); renderPanel();
}

// ---------------- duel ----------------
let onlineState = { status: 'idle', text: '' };
function recordLine(rec) {
  const streak = rec.streak ? ` · 🔥 streak ${rec.streak}` : '';
  const best = rec.bestStreak ? ` (best ${rec.bestStreak})` : '';
  const season = rec.seasonKey ? ` · ${rec.seasonKey} ${rec.seasonWins || 0}W/${rec.seasonLosses || 0}L` : '';
  return `🏆 ${rec.wins}W / ${rec.losses}L${streak}${best}${season}`;
}

function lanHint() {
  const urls = (App.info && App.info.lanUrls) || [];
  const hosted = App.info && App.info.hostedServer;
  if (hosted && hosted.urls && hosted.urls.length) return hosted.urls;
  return urls;
}

function onlineStatusCb() {
  return (st, text, extra) => {
    onlineState = { status: st, text, extra: extra || {} };
    const el = panel.querySelector('#onStatus'); if (el) el.textContent = text;
    const code = extra && extra.code;
    const codeEl = panel.querySelector('#roomCode');
    if (codeEl && code) codeEl.textContent = code;
    const wrap = panel.querySelector('#roomWrap');
    if (wrap) wrap.classList.toggle('hidden', !code);
    const busy = st === 'queued' || st === 'connecting' || st === 'room';
    for (const id of ['findBtn', 'createBtn', 'joinBtn']) {
      const b = panel.querySelector('#' + id);
      if (b && id === 'findBtn') b.textContent = busy && onlineDuel.mode === 'queue' ? 'Cancel' : 'Find anyone';
      if (b && id === 'createBtn') b.textContent = busy && onlineDuel.mode === 'create' ? 'Cancel room' : 'Create room';
    }
  };
}

function saveServerUrl(pb) {
  const url = (pb.querySelector('#srv')?.value || '').trim();
  if (url) { App.save.settings.serverUrl = url; persist(); }
  return App.save.settings.serverUrl;
}

function renderDuel(pb) {
  const s = App.save;
  const stance = normalizeStance(s.settings && s.settings.duelStance);
  const cheer = s.settings && s.settings.duelCheer !== false;
  const f = makeFighter({ ...s.pet, equipped: s.equipped, stance });
  const st = f.stats;
  const skills = skillsFor(s.pet.species, s.pet.level);
  const urls = lanHint();
  const hosted = App.info && App.info.hostedServer;
  const roomCode = (onlineState.extra && onlineState.extra.code) || '';
  pb.innerHTML = `<div class="fighter"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><b>${SPECIES[s.pet.species].emoji} ${esc(s.pet.name)} · Lv.${s.pet.level}</b><span class="record">${recordLine(s.duelRecord)} · ⚡${powerScore(f)}</span></div>
      <div class="stl"><div><b>${st.hp}</b><span>HP</span></div><div><b>${st.atk}</b><span>ATK</span></div><div><b>${st.def}</b><span>DEF</span></div><div><b>${st.spd}</b><span>SPD</span></div><div><b>${st.crit}%</b><span>CRIT</span></div></div></div>
    <div class="section">Pre-fight stance</div>
    <div class="muted" style="margin:0 0 4px">Baked into the fighter before the bout — Steady matches the classic replay. No mid-fight clicking.</div>
    <div class="stance-row">${Object.values(STANCES).map((stn) => `<button type="button" class="stance-chip ${stance === stn.id ? 'on' : ''}" data-stance="${stn.id}" title="${esc(stn.hint)}">${esc(stn.name)}</button>`).join('')}</div>
    <label class="chk" style="margin:4px 0 8px"><input type="checkbox" id="duelCheer" ${cheer ? 'checked' : ''}/> Cheer before the bout (cosmetic — doesn't change damage)</label>
    <div class="section">Practice vs AI pet</div>
    <div class="diff"><button class="btn secondary" data-diff="easy">😊 Easy</button><button class="btn" data-diff="even">⚔️ Even</button><button class="btn purple" data-diff="hard">🔥 Hard</button></div>
    <div class="muted">Win coins and sometimes gear. Losing never costs you anything.</div>
    <div class="skills compact-skills">${skills.map((k) => `<div class="skill ${k.unlocked ? '' : 'locked'}"><b>${k.name}</b> ${k.unlocked ? '' : `(Lv.${k.unlock})`} — ${esc(k.desc)}</div>`).join('')}</div>
    <div class="online"><b>🌐 Play with a friend</b>
      <div class="muted">Both of you connect to the same server. Use a join code, or both click Find anyone. The fight plays at the same moment on both screens.</div>
      <label>Duel server</label>
      <input id="srv" value="${esc(s.settings.serverUrl)}" placeholder="ws://host:8787"/>
      <div class="lan-urls">${hosted ? `<b>Hosting on this computer.</b> Friends should enter: <code>${esc((hosted.urls && hosted.urls[0]) || ('ws://YOUR-LAN-IP:' + hosted.port))}</code>` : urls.length ? `If you host here, share: <code>${esc(urls[0])}</code>` : `On a LAN, share <code>ws://&lt;this-computer-ip&gt;:8787</code>`}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
        <button class="btn secondary" id="hostBtn">${hosted ? 'Stop hosting' : 'Host on this computer'}</button>
        <button class="btn purple" id="findBtn">${onlineState.status === 'queued' || onlineState.status === 'connecting' && onlineDuel.mode === 'queue' ? 'Cancel' : 'Find anyone'}</button>
        <button class="btn green" id="createBtn">${onlineState.status === 'room' ? 'Cancel room' : 'Create room'}</button>
      </div>
      <div class="join-row"><input id="joinCode" placeholder="Join code" maxlength="6" value=""/><button class="btn" id="joinBtn">Join</button></div>
      <div class="room-code ${roomCode ? '' : 'hidden'}" id="roomWrap">Share this code: <strong id="roomCode">${esc(roomCode)}</strong></div>
      <div class="muted" id="onStatus">${esc(onlineState.text)}</div>
    </div>`;
  pb.querySelectorAll('[data-stance]').forEach((b) => (b.onclick = () => {
    s.settings.duelStance = b.dataset.stance;
    persist(); renderDuel(pb);
  }));
  const cheerEl = pb.querySelector('#duelCheer');
  if (cheerEl) cheerEl.onchange = () => { s.settings.duelCheer = cheerEl.checked; persist(); };
  pb.querySelectorAll('[data-diff]').forEach((b) => (b.onclick = () => { if (s.pet.stats.energy < 5) { toast('Too sleepy to fight! Let your pet rest.'); return; } startLocalDuel(b.dataset.diff); }));
  const status = onlineStatusCb();
  pb.querySelector('#findBtn').onclick = () => {
    const url = saveServerUrl(pb);
    if (onlineState.status === 'queued' || onlineState.status === 'connecting' || onlineState.status === 'room') { onlineDuel.cancel(); return; }
    onlineDuel.find(url, status);
  };
  pb.querySelector('#createBtn').onclick = () => {
    const url = saveServerUrl(pb);
    if (onlineState.status === 'queued' || onlineState.status === 'connecting' || onlineState.status === 'room') { onlineDuel.cancel(); return; }
    onlineDuel.createRoom(url, status);
  };
  pb.querySelector('#joinBtn').onclick = () => {
    const url = saveServerUrl(pb);
    const code = normalizeJoinCode(pb.querySelector('#joinCode').value);
    if (!isValidJoinCode(code)) { toast('Enter a 4-letter join code'); return; }
    onlineDuel.joinRoom(url, code, status);
  };
  pb.querySelector('#hostBtn').onclick = async () => {
    if (hosted) {
      const res = await App.api.stopServer();
      if (res && res.ok) { toast('Stopped hosting'); App.info.hostedServer = null; renderPanel(); }
      return;
    }
    const res = await App.api.hostServer({ port: 8787 });
    if (res && res.ok) {
      App.info.hostedServer = { port: res.port, urls: res.urls || [] };
      const url = (res.urls && res.urls[0]) || `ws://localhost:${res.port}`;
      s.settings.serverUrl = url; persist();
      toast(`Hosting at ${url}`);
      renderPanel();
    } else {
      toast(`Could not host: ${(res && res.error) || 'unknown error'}`);
    }
  };
}

// ---------------- tasks ----------------
function renderTasks(pb) {
  const s = App.save;
  const tm = s.timer;
  pb.innerHTML = `<h3>⏱ Focus timer</h3>
    ${tm ? `<div class="todo"><span>${esc(tm.label)} · ends ${new Date(tm.endAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span><button class="btn small secondary" id="cancelTimer">Cancel</button></div>` : `<div style="display:flex;gap:6px">${[5, 15, 25, 50].map((m) => `<button class="btn small ${m === 25 ? '' : 'secondary'}" data-timer="${m}">${m} min</button>`).join('')}</div>`}
    <div class="section">⏰ Reminders</div>
    ${(s.reminders || []).sort((a, b) => a.dueAt - b.dueAt).map((r) => `<div class="todo"><span>${esc(r.what)} · ${new Date(r.dueAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span><button class="btn small secondary" data-delrem="${r.id}">✕</button></div>`).join('') || '<div class="muted">Ask in chat: "remind me in 20 minutes to drink water"</div>'}
    <div class="section">📝 Todo list</div>
    <div class="chatin" style="border:0;padding:0 0 8px"><input id="todoIn" placeholder="Add a todo…" maxlength="120"/><button class="btn small" id="todoAdd">Add</button></div>
    ${s.todos.map((t, i) => `<div class="todo ${t.done ? 'done' : ''}"><input type="checkbox" data-todo="${i}" ${t.done ? 'checked' : ''}/><span>${esc(t.text)}</span><button class="btn small secondary" data-deltodo="${i}">✕</button></div>`).join('') || '<div class="muted">Nothing yet. Finishing todos gives your pet XP!</div>'}`;
  pb.querySelectorAll('[data-timer]').forEach((b) => (b.onclick = () => { const m = +b.dataset.timer; startTimer(m * 60000, m === 25 ? 'Pomodoro focus' : 'Timer'); say(`${m}-minute timer started! You got this! ⏱️`); addXp(3); noteEvent('helper'); renderPanel(); }));
  const ct = pb.querySelector('#cancelTimer'); if (ct) ct.onclick = () => { s.timer = null; persist(); renderPanel(); };
  pb.querySelectorAll('[data-delrem]').forEach((b) => (b.onclick = () => { s.reminders = s.reminders.filter((r) => r.id !== b.dataset.delrem); scheduleReminders(); persist(); renderPanel(); }));
  const add = () => { const v = pb.querySelector('#todoIn').value.trim(); if (!v) return; s.todos.push({ text: v, done: false, t: Date.now() }); addXp(2); noteEvent('helper'); persist(); renderPanel(); };
  pb.querySelector('#todoAdd').onclick = add;
  pb.querySelector('#todoIn').onkeydown = (e) => { if (e.key === 'Enter') add(); };
  pb.querySelectorAll('[data-todo]').forEach((c) => (c.onchange = () => {
    const t = s.todos[+c.dataset.todo]; t.done = c.checked;
    if (c.checked && !t.xpGiven) { t.xpGiven = true; addXp(8); noteEvent('helper'); burst(['✅', '⭐'], 4); say(`"${t.text}" done! Yay! 🎉`); App.brain.react('excited'); }
    persist(); renderPanel();
  }));
  pb.querySelectorAll('[data-deltodo]').forEach((b) => (b.onclick = () => { s.todos.splice(+b.dataset.deltodo, 1); persist(); renderPanel(); }));
}

// ---------------- settings ----------------
function renderSettings(pb) {
  const s = App.save, st = s.settings;
  const friends = rosterList(s);
  const friendsHTML = `<div class="section">Friends</div>
    <div class="muted" style="margin-bottom:6px">One friend on the desktop at a time. Switching keeps your coins, items and cards.</div>
    <div class="friends">${friends.map((f) => `<button type="button" class="friend ${f.active ? 'active' : ''} ${f.adopted ? '' : 'empty'}" data-friend="${f.id}">
      <div class="fn">${esc(f.name)}</div>
      <div class="fs">${f.adopted ? `Lv.${f.level}${f.active ? ' · out now' : ''}` : 'Not invited yet'}</div>
    </button>`).join('')}</div>
    <div class="invite-row">
      <button type="button" class="btn secondary" id="customizeLook">Customize look…</button>
      <button type="button" class="btn secondary" id="inviteFriend">Invite a friend…</button>
    </div>`;
  pb.innerHTML = `<div class="settings"><h3>Settings</h3>
    ${friendsHTML}
    <label>Pet name</label><input id="setName" value="${esc(s.pet.name)}" maxlength="20"/>
    <label>Your name (optional)</label><input id="setOwner" value="${esc(st.ownerName || '')}" maxlength="24" placeholder="I'll use this when we chat"/>
    <label>Pet size</label><select id="setSize">${['small', 'medium', 'large'].map((z) => `<option ${st.size === z ? 'selected' : ''}>${z}</option>`).join('')}</select>
    <div class="section">Home</div>
    <div class="muted" style="margin-bottom:6px">Calm and <b>Go home</b> walk here. Call Pet Here still comes to the cursor — on whatever display it's on.</div>
    <div class="home-row">${['bottom-right', 'dock', 'menubar', 'titlebar'].map((k) => `<button type="button" class="home-chip ${((s.home && s.home.kind) || 'bottom-right') === k ? 'on' : ''}" data-home="${k}">${esc(homeLabel({ kind: k }))}</button>`).join('')}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0 10px">
      <button type="button" class="btn secondary" id="setHomeHere">Set home here</button>
      <button type="button" class="btn secondary" id="goHomeBtn">Go home</button>
    </div>
    <div class="section">Displays</div>
    <div class="muted" id="displayNote" style="margin-bottom:8px"></div>
    <div class="muted">Timer and reminder banners stay silent and won't steal focus. If macOS Focus or Do Not Disturb is on, we skip those system toasts so they don't break it. Opening a panel is the only time we ask for keyboard focus.</div>
    <div class="section">🔊 Sound</div>
    <label class="chk"><input type="checkbox" id="setSound" ${st.sound === false ? '' : 'checked'}/> Sound effects</label>
    <label>Volume</label><input id="setVol" type="range" min="0" max="100" value="${Math.round((st.volume == null ? 0.7 : st.volume) * 100)}"/>
    <label class="chk"><input type="checkbox" id="setMusic" ${st.music ? 'checked' : ''}/> Soft background loop (off by default)</label>
    <div class="section">🖥 Desktop manners</div>
    <label class="chk"><input type="checkbox" id="setCalm" ${st.calmMode ? 'checked' : ''}/> Calm mode — stay put, no wandering or attention-seeking</label>
    <label class="chk"><input type="checkbox" id="setFollow" ${st.followMouse ? 'checked' : ''}/> Follow the cursor (never steals or blocks it)</label>
    <label class="chk"><input type="checkbox" id="setPerch" ${st.perchWindows === false ? '' : 'checked'}/> Sit on window title bars, the menu bar and the Dock</label>
    <label class="chk"><input type="checkbox" id="setIdle" ${st.idleSleep === false ? '' : 'checked'}/> Nap when you're away, and greet you when you come back</label>
    <label class="chk"><input type="checkbox" id="setTuck" ${st.tuckFullscreen === false ? '' : 'checked'}/> Tuck away when an app is fullscreen or fills the screen (extends Hide; Calm still works on its own)</label>
    <div class="muted" id="axNote" style="margin:6px 0 8px"></div>
    <div class="section">🧠 AI brain (optional)</div>
    <div class="muted" style="margin-bottom:6px">Any OpenAI-compatible API. Leave empty to use the built-in offline brain${App.info.envLlm ? ' (an API key is set via environment variable)' : ''}.</div>
    <label>API base URL</label><input id="setBase" value="${esc(st.baseUrl)}" placeholder="https://api.openai.com/v1"/>
    <label>API key</label><input id="setKey" type="password" value="${esc(st.apiKey)}" placeholder="sk-…"/>
    <label>Model</label><input id="setModel" value="${esc(st.model)}" placeholder="gpt-4o-mini"/>
    <div class="section">⚔️ Duel server</div>
    <input id="setSrv" value="${esc(st.serverUrl)}" placeholder="ws://host:8787"/>
    <div class="lan-urls muted">${(App.info && App.info.hostedServer) ? `This computer is hosting. Friends join at: <code>${esc((App.info.hostedServer.urls && App.info.hostedServer.urls[0]) || ('ws://LAN-IP:' + App.info.hostedServer.port))}</code>` : ((App.info && App.info.lanUrls && App.info.lanUrls.length) ? `LAN address if you host here: <code>${esc(App.info.lanUrls[0])}</code><br/>Host from the Duel tab, or run <code>npm run server</code> in a terminal.` : `To host for a friend: Duel tab → Host on this computer, or run <code>npm run server</code> and share <code>ws://YOUR-LAN-IP:8787</code>.`)}</div>
    <div style="display:flex;gap:8px;margin-top:6px"><button class="btn green" id="saveSet">Save</button><button class="btn secondary" id="quitBtn">Quit</button></div>
    <div class="muted" style="margin-top:12px">Controls: drag the pet to move it · click to boop (or a front paw for a high-five) · rub the cursor over it to pet · right-click or double-click for this menu · tray/menu-bar icon for more, including Calm mode and Hide.</div></div>`;
  const liveSound = () => {
    st.sound = pb.querySelector('#setSound').checked;
    st.volume = (+pb.querySelector('#setVol').value) / 100;
    st.music = pb.querySelector('#setMusic').checked;
    applySoundSettings(st);
  };
  const liveDesktop = () => {
    st.calmMode = pb.querySelector('#setCalm').checked;
    st.followMouse = pb.querySelector('#setFollow').checked;
    st.perchWindows = pb.querySelector('#setPerch').checked;
    st.idleSleep = pb.querySelector('#setIdle').checked;
    st.tuckFullscreen = pb.querySelector('#setTuck').checked;
    persist();
    if (App.updateTuckFromImmersive) App.updateTuckFromImmersive();
  };
  pb.querySelector('#setSound').onchange = liveSound;
  pb.querySelector('#setVol').oninput = liveSound;
  pb.querySelector('#setMusic').onchange = liveSound;
  for (const id of ['setCalm', 'setFollow', 'setPerch', 'setIdle', 'setTuck']) {
    pb.querySelector('#' + id).onchange = liveDesktop;
  }
  const ax = pb.querySelector('#axNote');
  if (ax && App.info && App.info.platform === 'darwin') {
    const access = App._surfaceAccess;
    if (access === 'denied' || access === 'unknown' || !access) {
      ax.innerHTML = `To sit on other apps' windows (not just the menu bar and Dock), and to tuck away when another app is fullscreen, grant <b>Accessibility</b> to AI Desktop Pet in System Settings → Privacy &amp; Security. This is optional and read-only — the pet will never move your windows. Menu bar and Dock sitting still work without it. <button class="btn small secondary" id="axBtn" type="button">Open Accessibility settings</button>`;
      const btn = pb.querySelector('#axBtn');
      if (btn) btn.onclick = async () => { if (App.api.requestWindowAccess) await App.api.requestWindowAccess(); };
    } else if (access === 'ok') {
      ax.textContent = 'Window sitting is on (Accessibility granted). The pet can ride a window when it moves, and will never move it for you.';
    }
  }
  pb.querySelector('#saveSet').onclick = () => {
    s.pet.name = pb.querySelector('#setName').value.trim() || s.pet.name;
    st.ownerName = (pb.querySelector('#setOwner')?.value || '').trim();
    const newSize = pb.querySelector('#setSize').value;
    st.baseUrl = pb.querySelector('#setBase').value.trim();
    st.apiKey = pb.querySelector('#setKey').value.trim();
    st.model = pb.querySelector('#setModel').value.trim();
    st.serverUrl = pb.querySelector('#setSrv').value.trim();
    liveSound(); liveDesktop();
    if (newSize !== st.size) { st.size = newSize; spawnPet(); }
    persist(); toast('Settings saved ✓'); renderPanel();
  };
  const invite = () => {
    showPicker(async (species, name, choices = {}) => {
      const coins = App.save.coins;
      const r = applyCustomize(App.save, { species, name, colorway: choices.colorway, look: choices.look }, 'invite');
      if (!r.ok) { toast('Could not invite that friend.'); return; }
      App.save.coins = coins; // belt-and-suspenders with applyCustomize
      const x = App.brain ? App.brain.x : undefined;
      const y = App.brain ? App.brain.y : undefined;
      spawnPet();
      if (App.brain && x != null) { App.brain.x = x; App.brain.y = y; App.brain.set('wave', 2.2); App.brain.paused = isPanelOpen(); }
      say(`Hi! I'm ${App.save.pet.name}! I'll take this shift 💕`, 3500);
      toast(r.already ? `Switched to ${App.save.pet.name}. Progress stays put.` : `${App.save.pet.name} joined you. Coins and items are still yours.`);
      persist(true); renderPanel();
    }, { mode: 'invite' });
  };
  const restyle = () => {
    showPicker(async (species, name, choices = {}) => {
      const r = applyCustomize(App.save, { species, name, colorway: choices.colorway, look: choices.look }, 'restyle');
      if (!r.ok) { toast('Could not update look.'); return; }
      spawnPet();
      if (App.brain) App.brain.set('wave', 1.6);
      toast(`Look updated — ${App.save.pet.name}`);
      persist(true); renderPanel();
    }, { mode: 'restyle' });
  };
  const inviteBtn = pb.querySelector('#inviteFriend');
  if (inviteBtn) inviteBtn.onclick = invite;
  const customizeBtn = pb.querySelector('#customizeLook');
  if (customizeBtn) customizeBtn.onclick = restyle;
  pb.querySelectorAll('[data-friend]').forEach((el) => (el.onclick = () => {
    const id = el.dataset.friend;
    const row = friends.find((f) => f.id === id);
    if (!row) return;
    if (row.active) return;
    if (row.adopted) switchFriend(id);
    else invite();
  }));
  const displayNote = pb.querySelector('#displayNote');
  if (displayNote) {
    const list = (App.info && App.info.displays) || [];
    const n = list.length;
    if (n <= 1) {
      displayNote.textContent = 'This computer currently reports one display. Call Pet Here still follows the cursor; when a second monitor is attached the overlay covers it too, and summoning lands on the cursor\u2019s display.';
    } else {
      displayNote.textContent = `${summarizeDisplays(list)} connected. Call Pet Here follows the cursor\u2019s display. The pet can walk across the combined desk.`;
    }
  }
  pb.querySelectorAll('[data-home]').forEach((b) => (b.onclick = () => {
    s.home = { ...(s.home || {}), kind: b.dataset.home };
    persist(); renderSettings(pb);
  }));
  const setHere = pb.querySelector('#setHomeHere');
  if (setHere) setHere.onclick = async () => {
    const { snapshotHomeHere: snap } = await import('../shared/home.mjs');
    const displays = (App.info && App.info._localDisplays) || [];
    const perch = App.brain && App.brain.perch;
    const surf = perch && (App.brain.surfaces || []).find((x) => x.id === perch.id);
    s.home = snap({ x: App.brain.x, y: App.brain.y, perch: surf ? { id: surf.id, kind: surf.kind } : null, displays });
    persist(); toast('Home set: ' + homeLabel(s.home));
    renderSettings(pb);
  };
  const goBtn = pb.querySelector('#goHomeBtn');
  if (goBtn) goBtn.onclick = async () => {
    const m = await import('./app.mjs');
    m.goHome();
  };
  pb.querySelector('#quitBtn').onclick = () => { persist(true); App.api.quit(); };

}

// ---------------- picker / customize ----------------
export function showPicker(onDone, opts = {}) {
  const mode = opts.mode || (App.save && App.save.pet ? 'invite' : 'create');
  const el = document.getElementById('picker');
  el.classList.remove('hidden');
  App.api.forceInteractive(true);

  const adopted = new Set(
    (mode !== 'create' && App.save) ? rosterList(App.save).filter((f) => f.adopted).map((f) => f.id) : [],
  );
  let sel = (mode === 'restyle' && App.save && App.save.pet && App.save.pet.species)
    || (mode === 'invite' && (SPECIES_IDS.find((id) => !adopted.has(id)) || (App.save && App.save.pet && App.save.pet.species)))
    || 'mochi';

  const existingLook = (mode !== 'create' && App.save && App.save.style && App.save.style.look)
    || (mode === 'restyle' && App.save && App.save.roster && App.save.roster[sel] && App.save.roster[sel].look)
    || null;
  let look = { ...speciesDefaultLook(sel), ...(existingLook || {}) };

  const headlines = {
    create: 'Create your pet ✨',
    invite: 'Invite a friend ✨',
    restyle: 'Customize look ✨',
  };
  const blurbs = {
    create: 'Mix ears, face, colors and shape — live preview updates as you go. You can restyle anytime later.',
    invite: 'One friend on the desktop at a time. Coins, items, cards and goals stay with you.',
    restyle: 'Remix the friend who’s out now. Progress stays put.',
  };
  let nameIn = null;
  const actionLabel = () => {
    const n = (nameIn && nameIn.value && nameIn.value.trim()) || SPECIES[sel].name;
    if (mode === 'restyle') return `Save look for ${n}`;
    if (mode === 'invite' && adopted.has(sel)) return `Switch to ${n}`;
    if (mode === 'invite') return `Invite ${n} 💕`;
    return `Meet ${n} 💕`;
  };

  const lookOpts = lookOptionsFor(App.save, mode === 'create' ? 'create' : 'restyle');
  const speciesLocked = mode === 'restyle';

  const partRow = (kind, label) => {
    const opts = lookOpts[kind] || [];
    return `<div class="cust-label">${label}</div>
      <div class="part-row" data-part="${kind}">${opts.map((p) => {
        const on = look[kind] === p.id ? 'on' : '';
        const locked = p.available ? '' : 'locked';
        const tip = p.available ? (p.hint || p.name) : `${p.name} — keep playing to unlock`;
        const swatch = p.tint || p.color || '';
        const sw = swatch ? `<i style="background:${swatch}"></i>` : '';
        return `<button type="button" class="part-chip ${on} ${locked}" data-part="${kind}" data-id="${p.id}" title="${esc(tip)}" ${p.available ? '' : 'disabled'}>${sw}<span>${esc(p.name)}</span></button>`;
      }).join('')}</div>`;
  };

  const speciesCards = SPECIES_IDS.map((id) => {
    const locked = speciesLocked && id !== sel;
    const already = mode === 'invite' && adopted.has(id);
    return `<button type="button" class="sp-chip ${id === sel ? 'sel' : ''} ${locked ? 'dim' : ''}" data-sp="${id}" ${locked ? 'disabled' : ''}>
      <span class="sp-emoji">${SPECIES[id].emoji}</span>
      <span class="sp-name">${esc(SPECIES[id].name)}</span>
      <span class="sp-title">${esc(SPECIES[id].title)}</span>
      ${already ? '<span class="sp-tag">friend</span>' : ''}
    </button>`;
  }).join('');

  const startName = (mode !== 'create' && App.save && App.save.pet && (mode === 'restyle' || adopted.has(sel)))
    ? (mode === 'restyle' ? App.save.pet.name : (App.save.roster[sel]?.name || SPECIES[sel].name))
    : SPECIES[sel].name;

  el.innerHTML = `<div class="picker-box customize-box creator-box">
    <h1>${headlines[mode] || headlines.create}</h1>
    <p>${blurbs[mode] || blurbs.create}</p>
    <div class="customize-grid">
      <div class="customize-preview">
        <canvas id="custPreview" width="640" height="560"></canvas>
        <div class="customize-caption" id="custCaption">${esc(SPECIES[sel].name)} · ${esc(SPECIES[sel].title)}</div>
        <div class="creator-pose-row">
          <button type="button" class="btn small secondary" data-expr="idle">Idle</button>
          <button type="button" class="btn small secondary" data-expr="smile">Smile</button>
          <button type="button" class="btn small secondary" data-expr="frown">Frown</button>
        </div>
      </div>
      <div class="customize-form creator-form">
        <div class="cust-label">Species base</div>
        <div class="sp-row">${speciesCards}</div>
        <div class="cust-label">Name</div>
        <input id="petName" placeholder="Name your pet" maxlength="20" value="${esc(startName)}"/>
        ${partRow('ears', 'Ears')}
        ${partRow('face', 'Face')}
        ${partRow('coat', 'Coat color')}
        ${partRow('accent', 'Accent')}
        ${partRow('shape', 'Body shape')}
        <div class="pd cust-blurb" id="custBlurb">${esc(SPECIES[sel].blurb)}</div>
        <div class="pick-name customize-actions">
          <button class="btn" id="adopt">${actionLabel()}</button>
          ${mode !== 'create' ? '<button class="btn secondary" id="pickCancel">Cancel</button>' : ''}
        </div>
      </div>
    </div>
  </div>`;

  nameIn = el.querySelector('#petName');
  const adopt = el.querySelector('#adopt');
  const caption = el.querySelector('#custCaption');
  const blurbEl = el.querySelector('#custBlurb');
  const canvas = el.querySelector('#custPreview');
  let expr = 'idle';

  const syncChrome = () => {
    adopt.textContent = actionLabel();
    caption.textContent = `${nameIn.value.trim() || SPECIES[sel].name} · ${SPECIES[sel].title}`;
    blurbEl.textContent = SPECIES[sel].blurb;
    el.querySelectorAll('.sp-chip').forEach((b) => b.classList.toggle('sel', b.dataset.sp === sel));
    el.querySelectorAll('.part-chip').forEach((b) => {
      b.classList.toggle('on', look[b.dataset.part] === b.dataset.id);
    });
  };

  const paintPreview = () => {
    if (!previewModel) return;
    previewModel.setLook(look);
  };

  el.querySelectorAll('.sp-chip').forEach((b) => (b.onclick = () => {
    if (speciesLocked) return;
    const prevDefault = SPECIES[sel].name;
    const prevRoster = (App.save && App.save.roster && App.save.roster[sel] && App.save.roster[sel].name) || prevDefault;
    const wasDefault = !nameIn.value.trim() || nameIn.value === prevDefault || nameIn.value === prevRoster;
    sel = b.dataset.sp;
    // Keep chosen parts; fill gaps from species defaults
    look = { ...speciesDefaultLook(sel), ...look };
    if (wasDefault) {
      nameIn.value = (mode === 'invite' && App.save && App.save.roster && App.save.roster[sel])
        ? App.save.roster[sel].name
        : SPECIES[sel].name;
    }
    rebuildPreview();
    syncChrome();
  }));

  el.querySelectorAll('.part-chip').forEach((b) => (b.onclick = () => {
    if (b.disabled) return;
    look[b.dataset.part] = b.dataset.id;
    paintPreview();
    syncChrome();
  }));
  el.querySelectorAll('[data-expr]').forEach((b) => (b.onclick = () => { expr = b.dataset.expr; }));
  nameIn.oninput = () => syncChrome();

  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, canvas, preserveDrawingBuffer: true });
  r.setPixelRatio(1);
  r.setSize(640, 560, false);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.setClearColor(0x000000, 0);
  const cam = new THREE.PerspectiveCamera(28, 640 / 560, 0.1, 100);
  cam.position.set(0, 2.15, 8.6); cam.lookAt(0, 1.35, 0);
  let previewModel = null;
  let scene = null;
  const rebuildPreview = () => {
    scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0xffe0d0, 1.65));
    const dl = new THREE.DirectionalLight(0xffffff, 1.55); dl.position.set(-2, 3.2, 4); scene.add(dl);
    const rim = new THREE.DirectionalLight(0xffc6e8, 0.45); rim.position.set(3, 1.5, -2); scene.add(rim);
    previewModel = buildPet(sel, {}, { look });
    scene.add(previewModel.root);
  };
  rebuildPreview();

  let raf, last = performance.now();
  const loop = (now) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const t = now / 1000;
    if (previewModel && scene) {
      const base = previewPose(t, true, sel);
      if (expr === 'smile') Object.assign(base, { happy: 1, mouth: 0, frown: 0, brow: 0 });
      if (expr === 'frown') Object.assign(base, { happy: 0, frown: 1, brow: 1, mouth: 0, earPerk: -0.2 });
      previewModel.update(base, dt, t);
      // Prefer readable front / ¾ — gentle sway, not a full turntable that hides the face
      previewModel.yawG.rotation.y = 0.42 + Math.sin(t * 0.65) * 0.14;
      r.render(scene, cam);
    }
  };
  raf = requestAnimationFrame(loop);
  syncChrome();

  const finish = async () => {
    cancelAnimationFrame(raf);
    r.dispose();
    const choices = createChoices({ species: sel, name: nameIn.value, look });
    if (mode !== 'create') {
      choices.look = look;
      choices.colorway = choices.colorway;
    }
    el.classList.add('hidden'); el.innerHTML = '';
    App.api.forceInteractive(false);
    await onDone(choices.species, choices.name, { colorway: choices.colorway, look: choices.look, mode });
  };
  adopt.onclick = finish;
  nameIn.onkeydown = (e) => { if (e.key === 'Enter') finish(); };
  const cancel = el.querySelector('#pickCancel');
  if (cancel) cancel.onclick = () => {
    cancelAnimationFrame(raf); r.dispose();
    el.classList.add('hidden'); el.innerHTML = '';
    App.api.forceInteractive(false);
  };

  App._pickerSelect = (id) => el.querySelector(`.sp-chip[data-sp="${id}"]`)?.click();
  App._customizePart = (kind, id) => el.querySelector(`.part-chip[data-part="${kind}"][data-id="${id}"]`)?.click();
  App._customizeColorway = (id) => {
    // Map legacy colorway demo hooks onto coats
    const map = { default: 'cream', blush: 'peach', mint: 'mintfog', dusk: 'lavender' };
    App._customizePart('coat', map[id] || 'cream');
  };
  App._customizeName = (n) => { nameIn.value = n; syncChrome(); };
  App._customizeExpr = (e) => { expr = e || 'idle'; };
  App._pickerFinish = finish;
  App._customizeState = () => ({ species: sel, name: nameIn.value, look: { ...look }, mode });
}

function previewPose(t, sel, id) {
  const p = { legAmp: 0, legSpeed: 0, bob: 0, sit: 0, lie: 0, headTilt: Math.sin(t * 1.2) * 0.12, headPitch: 0, headYaw: 0, earPerk: sel ? 0.8 : 0, tailSpeed: sel ? 6 : 2, tailAmp: sel ? 0.7 : 0.3, eyeOpen: 1, happy: sel && Math.sin(t * 2) > 0.3 ? 1 : 0, mouth: sel ? 1 : 0, squash: 0, jump: sel ? Math.abs(Math.sin(t * 4)) * 0.25 : 0, dangle: 0, weaponSwing: 0, lean: 0, breathe: 1, stretch: 0 };
  return p;
}
