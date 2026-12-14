// Offline, rule-based pet brain + helper-task parsing (reminders, timers, todos, math).
// Returns { text, action?, xp, task? } where task is a structured helper request for the app to execute.
import { SPECIES } from './pets.mjs';
import { drawsLeft, DRAWS_PER_DAY, dayKey } from './cards.mjs';
import { questView } from './quests.mjs';

const PERSONA = {
  mochi: {
    sound: ['Woof!', 'Arf arf!', '*wags tail*', '*happy bork*'],
    style: (t) => t,
    hi: ['Woof! Hi hi hi! I missed you SO much!', 'Arf! You\'re back! Best day ever!', '*zooms in a circle* Hiii!'],
    love: ['I love you too! *licks your cursor*', '*rolls over for belly rubs* You\'re my favorite human!'],
    bored: ['Wanna play fetch with a browser tab?', 'Let\'s go on an adventure! ...around the desktop!'],
  },
  lumi: {
    sound: ['Nya~', 'Mrrrow.', '*flicks tail*', '*purrs softly*'],
    style: (t) => t,
    hi: ['Oh, it\'s you. ...I wasn\'t waiting or anything. Nya~', 'Mrrow. The stars told me you\'d come.', 'Hmph. Hi. *purrs anyway*'],
    love: ['...Fine. I like you too. Don\'t tell anyone. Nya~', '*headbutts your cursor* That means yes.'],
    bored: ['I could knock some windows off the screen... just saying.', 'Entertain me, human. Nya~'],
  },
  bamboo: {
    sound: ['*twitches nose*', '*soft thump*', '*munch munch*', '*ears perk up*'],
    style: (t) => t,
    hi: ['Hello, friend. It\'s a lovely day to grow a little. 🌱', '*thump thump* Oh! Welcome back.', 'Hi there~ Did you drink some water today?'],
    love: ['Aww... my heart is blooming! 🌸', '*nuzzles* I\'m really glad you\'re here.'],
    bored: ['Shall we take a little stretch break together?', 'Let\'s sit quietly and watch the cursor go by~'],
  },
};

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// Animation tags the offline brain and optional LLM can request.
export const CHAT_ACTIONS = ['excited', 'happy', 'nuzzle', 'nod', 'tilt', 'sit', 'lie', 'sleep', 'stretch', 'look', 'play', 'jump', 'sad', 'walk', 'roll', 'wave', 'paw', 'beg', 'groom', 'zoomies', 'shake', 'yawn', 'come'];

export function parseActionTag(text) {
  const re = new RegExp('\\[(' + CHAT_ACTIONS.join('|') + ')\\]\\s*$', 'i');
  const m = String(text || '').match(re);
  return { text: String(text || '').replace(re, '').trim(), action: m ? m[1].toLowerCase() : null };
}


export function parseDuration(text) {
  // "5 minutes", "in 10 min", "30s", "1 hour", "1h 30m", "2 hrs"
  const re = /(\d+(?:\.\d+)?)\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h)\b/gi;
  let ms = 0, m, found = false;
  while ((m = re.exec(text))) {
    found = true;
    const n = parseFloat(m[1]);
    const u = m[2].toLowerCase();
    if (u.startsWith('h')) ms += n * 3600e3;
    else if (u.startsWith('m')) ms += n * 60e3;
    else ms += n * 1e3;
  }
  return found ? Math.round(ms) : null;
}

export function fmtDuration(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} second${s === 1 ? '' : 's'}`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'}`;
  const h = Math.floor(m / 60), r = m % 60;
  return `${h} hour${h === 1 ? '' : 's'}${r ? ` ${r} min` : ''}`;
}

function safeMath(expr) {
  const clean = expr.replace(/x/gi, '*').replace(/÷/g, '/').replace(/[^0-9+\-*/().% ]/g, '');
  if (!/\d/.test(clean) || !/[+\-*/%]/.test(clean)) return null;
  try {
    // eslint-disable-next-line no-new-func
    const v = Function(`"use strict"; return (${clean});`)();
    return Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : null;
  } catch { return null; }
}

// Detect helper tasks. Always handled locally (even when an LLM is configured).
export function parseTask(text) {
  const t = text.trim();
  const low = t.toLowerCase();
  let m;
  // Reminder: "remind me in 10 minutes to stretch" / "remind me to stretch in 10 min"
  if (/\bremind me\b/.test(low)) {
    const ms = parseDuration(low);
    let what = t.replace(/remind me/i, '').replace(/\b(in|after)\s+[\d.]+\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h)\b/gi, '')
      .replace(/[\d.]+\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?)\b/gi, '').replace(/^\s*(to|about|that)\s+/i, '').replace(/\s+(to|about)\s*$/i, '').trim();
    what = what.replace(/^to\s+/i, '').replace(/[.!?]+$/, '');
    if (!ms) return { kind: 'need_time', what };
    return { kind: 'reminder', ms, what: what || 'take a break' };
  }
  // Timer: "set a timer for 5 minutes", "timer 10m", "start a 25 minute timer", "pomodoro"
  if (/\bpomodoro\b/.test(low)) return { kind: 'timer', ms: 25 * 60e3, label: 'Pomodoro focus' };
  if (/\btimer\b/.test(low)) {
    if (/\b(cancel|stop|clear)\b/.test(low)) return { kind: 'timer_cancel' };
    const ms = parseDuration(low);
    if (ms) return { kind: 'timer', ms, label: 'Timer' };
    // "how much time is left on the timer?" is a question, not a request to start one.
    if (/\?/.test(t) || /\b(how much|how long|left|remaining|status)\b/.test(low)) return null;
    return { kind: 'need_time', what: 'timer' };
  }
  // Todos
  if ((m = t.match(/^(?:add\s+)?(?:a\s+)?(?:todo|to-do|task|note)[:\s]+(.+)$/i)) && !/^(list|show)/i.test(m[1])) {
    if (/^(list|show|all)$/i.test(m[1].trim())) return { kind: 'todo_list' };
    return { kind: 'todo_add', text: m[1].replace(/^(add|:)\s*/i, '').trim() };
  }
  if ((m = t.match(/^add\s+(.+?)\s+to\s+(?:my\s+)?(?:todo|to-do|task)s?(?:\s+list)?$/i))) return { kind: 'todo_add', text: m[1].trim() };
  if (/\b(my|show|list|what are my|see)\b.*\b(todos?|to-dos?|tasks|notes)\b/i.test(low) || /^(todos?|tasks)\??$/i.test(low)) return { kind: 'todo_list' };
  if ((m = low.match(/\b(?:done|finish(?:ed)?|complete(?:d)?|check off)\s+(?:todo\s+|task\s+)?#?(\d+)/))) return { kind: 'todo_done', index: parseInt(m[1], 10) };
  if (/\bclear\b.*\b(todos?|tasks|list)\b/.test(low)) return { kind: 'todo_clear' };
  // Time / date
  if (/\bwhat('?s| is)? (the )?time\b|\btime is it\b/.test(low)) return { kind: 'time' };
  if (/\bwhat('?s| is)? (the |today'?s )?date\b|\bwhat day is it\b/.test(low)) return { kind: 'date' };
  // Math
  if ((m = low.match(/(?:what(?:'s| is)|calculate|compute)\s+([-\d\s+*/x().%÷]+)\??$/)) || (m = low.match(/^([-\d\s+*/x().%÷]+)=?\s*\??$/))) {
    const v = safeMath(m[1]);
    if (v !== null) return { kind: 'math', expr: m[1].trim(), value: v };
  }
  return null;
}


// Pack the day's facts for chat. Replies stay short and only mention these when asked —
// never as unsolicited advice.
export function buildChatContext(save, now = Date.now()) {
  const pet = (save && save.pet) || {};
  const settings = (save && save.settings) || {};
  const ownerName = String(settings.ownerName || save.ownerName || '').trim();
  let cardsLeft = DRAWS_PER_DAY;
  let cardsDrawn = [];
  const today = dayKey(now instanceof Date ? now : new Date(now));
  try {
    if (save && save.cards && save.cards.day === today) {
      cardsLeft = drawsLeft(save.cards, today);
      cardsDrawn = (save.cards.history || []).map((c) => c.name).filter(Boolean);
    }
  } catch {}
  let currentGoal = null, allGoalsDone = false;
  try {
    const q = questView(save || {}, today);
    allGoalsDone = !!q.allDone;
    const g = (q.items || []).find((i) => !i.done);
    if (g) currentGoal = { title: g.title, progress: g.progress, target: g.target, remaining: g.remaining };
  } catch {}
  const rec = (save && save.duelRecord) || {};
  const timer = save && save.timer && save.timer.endAt > (typeof now === 'number' ? now : Date.now())
    ? { label: save.timer.label || 'Timer', remainingMs: save.timer.endAt - (typeof now === 'number' ? now : Date.now()) }
    : null;
  return {
    species: pet.species,
    name: pet.name,
    level: pet.level,
    stats: pet.stats || { hunger: 80, energy: 80, happy: 80 },
    ownerName,
    todos: (save && save.todos) || [],
    cardsLeft,
    cardsDrawn,
    currentGoal,
    allGoalsDone,
    duelRecord: rec,
    lastDuel: (save && save.lastDuel) || null,
    timer,
  };
}

function dayContextBlurb(ctx) {
  const bits = [];
  if (ctx.ownerName) bits.push(`The user's name is ${ctx.ownerName}. Use it only when it feels natural — greetings, or if they ask.`);
  if (ctx.currentGoal) bits.push(`Today's current daily goal (only mention if asked): ${ctx.currentGoal.title} (${ctx.currentGoal.progress}/${ctx.currentGoal.target}).`);
  else if (ctx.allGoalsDone) bits.push(`Today's daily goals are all done (only mention if asked).`);
  if (ctx.cardsLeft != null) bits.push(`Card draws left today: ${ctx.cardsLeft} of ${DRAWS_PER_DAY} (only mention if asked).`);
  const rec = ctx.duelRecord || {};
  if (rec.wins != null || rec.losses != null) bits.push(`Duel record: ${rec.wins || 0}W/${rec.losses || 0}L${rec.streak ? `, streak ${rec.streak}` : ''} (only mention if asked).`);
  if (ctx.lastDuel && ctx.lastDuel.won != null) bits.push(`Last duel: ${ctx.lastDuel.won ? 'won' : 'lost'}${ctx.lastDuel.stance ? ` in a ${ctx.lastDuel.stance} stance` : ''}.`);
  if (ctx.timer) bits.push(`An active timer "${ctx.timer.label}" has about ${fmtDuration(ctx.timer.remainingMs)} left (only mention if asked).`);
  bits.push('Never volunteer unsolicited advice, productivity tips, or "you should" nudges. Keep replies short (1-3 sentences).');
  return bits.join(' ');
}

// Offline conversational reply. ctx: { species, name, stats:{hunger,energy,happy}, level, ownerName, todos }
export function offlineReply(text, ctx) {
  const P = PERSONA[ctx.species] || PERSONA.mochi;
  const low = text.toLowerCase();
  const sp = SPECIES[ctx.species];
  const snd = () => pick(P.sound);
  const st = ctx.stats || { hunger: 80, energy: 80, happy: 80 };

  if (/^(hi|hey|hello|yo|hiya|sup|good (morning|afternoon|evening))\b/.test(low)) {
    const base = pick(P.hi);
    const named = ctx.ownerName && !base.includes(ctx.ownerName);
    return { text: named ? `${base.replace(/(!|~)\s*$/, '$1')} Hi, ${ctx.ownerName}!` : base, action: 'wave', xp: 2 };
  }
  if (/\b(what'?s my name|what is my name|who am i|do you know my name|remember my name)\b/.test(low)) {
    return ctx.ownerName
      ? { text: `You're ${ctx.ownerName}! I wouldn't forget. ${snd()}`, action: 'nod', xp: 2 }
      : { text: `I don't think you told me your name yet — you can add it in More if you'd like. ${snd()}`, action: 'tilt', xp: 1 };
  }
  if (/how are you|how('?re| are) you (doing|feeling)|you ok/.test(low)) {
    if (st.hunger < 30) return { text: `${snd()} My tummy is rumbling... could I have a snack? 🍖`, action: 'sad', xp: 2 };
    if (st.energy < 25) return { text: `*yawn* I'm sooo sleepy... ${snd()}`, action: 'sleep', xp: 2 };
    if (st.happy < 35) return { text: `I'm a little lonely... maybe some pets? 🥺`, action: 'sad', xp: 2 };
    return { text: `${snd()} I feel great! Full tummy, happy heart, ready for adventure!`, action: 'happy', xp: 2 };
  }
  if (/\b(your name|who are you)\b/.test(low)) return { text: `I'm ${ctx.name}, ${sp.title}! Level ${ctx.level} and growing! ${snd()}`, action: 'happy', xp: 2 };
  if (/\b(love you|you'?re (cute|adorable|the best)|good (boy|girl|pet|bunny|kitty|pup)|cute|cuddle|belly rub|nuzzle)\b/.test(low)) return { text: pick(P.love), action: 'nuzzle', xp: 3, happy: 6 };
  if (/\b(hungry|food|eat|snack|feed)\b/.test(low)) return { text: st.hunger < 60 ? `Yes please! Right-click me and tap Give, or open Bag & Gear and tap Give on an apple! ${snd()}` : `I'm pretty full, but I'd never say no to a cupcake... 🧁`, action: st.hunger < 60 ? 'sad' : 'tilt', xp: 1 };
  if (/\b(sleep|nap|tired|bed|good ?night)\b/.test(low)) return { text: `*yawns* A little nap sounds perfect... Zzz`, action: 'sleep', xp: 2 };
  if (/\b(lie down|lay down)\b/.test(low) || /^(lie|lay)\b/.test(low)) return { text: `*flops down* Ahh, comfy. ${snd()}`, action: 'lie', xp: 1 };
  if (/\bstretch\b/.test(low)) return { text: `*big stretch* That feels better! ${snd()}`, action: 'stretch', xp: 1 };
  if (/\b(roll over|roll)\b/.test(low)) return { text: `*rolls over* Belly rubs? ${snd()}`, action: 'roll', xp: 2, happy: 3 };
  if (/\b(come here|come closer)\b/.test(low) || /^come!?$/.test(low)) return { text: `Coming! ${snd()}`, action: 'come', xp: 1 };
  if (/\b(shake|paw|high five|high-five)\b/.test(low)) return { text: `*offers a paw* ${snd()}`, action: 'paw', xp: 1 };
  if (/\b(beg|pretty please)\b/.test(low)) return { text: st.hunger < 60 ? `*sits up, paws out* A treat? ${snd()}` : `*sits pretty* ${snd()}`, action: 'beg', xp: 1 };
  if (/\b(groom|scratch your ear|wash your face)\b/.test(low)) return { text: `*tidy tidy* All clean! ${snd()}`, action: 'groom', xp: 1 };
  if (/\b(zoomies|zoom around|run around)\b/.test(low)) return { text: `*zooms in a circle* Wheee! ${snd()}`, action: 'zoomies', xp: 2, happy: 4 };
  if (/\b(wave|say hi|say bye|hello with your paw)\b/.test(low)) return { text: `*waves* ${snd()}`, action: 'wave', xp: 1 };
  if (/\b(play|fetch|game|fun|dance)\b/.test(low)) return { text: `Yay, let's play! ${snd()}`, action: 'play', xp: 3, happy: 5 };
  if (/\b(jump|hop)\b/.test(low)) return { text: `Boing! ${snd()}`, action: 'jump', xp: 1 };
  if (/\b(sit)\b/.test(low)) return { text: `*sits nicely* Treat? ${snd()}`, action: 'sit', xp: 1 };
  if (/\b(joke|funny|laugh)\b/.test(low)) {
    const jokes = [
      'Why did the computer go to the vet? It had a nasty byte! 🐾',
      'What do you call a sleeping pet in a laptop? A screen-saver! 😴',
      'Why don\'t bunnies ever get lost online? They always follow the hop-links! 🐰',
      'How does a kitten fix a bug? It just knocks it off the desk. Nya~',
      'Why did the puppy sit by the WiFi router? For a strong connection! 🐶',
    ];
    return { text: pick(jokes), action: 'happy', xp: 2 };
  }
  if (/\b(sad|stress|stressed|tired of|anxious|bad day|upset|lonely|depressed)\b/.test(low)) return { text: `*snuggles up to you* I'm right here. Take a deep breath with me... in... and out. You're doing better than you think. 💛`, action: 'nuzzle', xp: 3, happy: 3 };
  if (/\b(duel|fight|battle|combat)\b/.test(low)) {
    const rec = ctx.duelRecord || {};
    const last = ctx.lastDuel;
    const recLine = (rec.wins || rec.losses) ? ` We're ${rec.wins || 0}W/${rec.losses || 0}L${rec.streak ? ` with a streak of ${rec.streak}` : ''}.` : '';
    const lastLine = last && last.won != null ? (last.won ? ' Last time we won!' : ' Last time we came up short — no cost, we can go again.') : '';
    return { text: `A duel? I'm ready!${recLine}${lastLine} Open the Duel tab and pick a stance if you like. ⚔️`, action: 'excited', xp: 1 };
  }
  if (/\b(cards?|draws?|gift|present)\b/.test(low)) {
    const left = ctx.cardsLeft != null ? ctx.cardsLeft : DRAWS_PER_DAY;
    return { text: left ? `You've got ${left} of ${DRAWS_PER_DAY} free card draws left today! Want to see what we get? ✨` : `We're out of free draws until tomorrow. I can still chat! ✨`, action: 'excited', xp: 1 };
  }
  if (/\b(goals?|quests?|what'?s left today|daily goal)\b/.test(low)) {
    if (ctx.allGoalsDone) return { text: `We already finished today's goals! Nice work. ${snd()}`, action: 'happy', xp: 2 };
    if (ctx.currentGoal) {
      const g = ctx.currentGoal;
      return { text: `Today's up next: ${g.title} (${Math.min(g.progress, g.target)}/${g.target}). Just a little one — no rush. ${snd()}`, action: 'nod', xp: 2 };
    }
    return { text: `Today's goals are in the Goals tab, if you feel like peeking. ${snd()}`, action: 'tilt', xp: 1 };
  }
  if (/\b(timer|pomodoro|how much time|time left)\b/.test(low) && ctx.timer) {
    return { text: `Your ${ctx.timer.label} still has ${fmtDuration(ctx.timer.remainingMs)} to go. I'll keep watch. ⏱️`, action: 'nod', xp: 1 };
  }
  if (/\b(help|what can you do|commands)\b/.test(low)) {
    return { text: `I can chat, tell jokes, and help out! Try:\n• "remind me in 10 minutes to stretch"\n• "set a timer for 25 minutes" or "pomodoro"\n• "todo buy milk", "my todos", "done 1"\n• "what time is it", "what is 12*7"\nEvery task helps me earn XP! ${snd()}`, action: 'tilt', xp: 1 };
  }
  if (/\b(thank|thanks|thx|ty)\b/.test(low)) return { text: `Anytime! That's what pets are for. ${snd()}`, action: 'nod', xp: 2 };
  if (/\b(bye|see you|later|gtg)\b/.test(low)) return { text: `Bye bye! I'll guard the desktop while you're gone! ${snd()}`, action: 'wave', xp: 1 };
  if (/\?$/.test(low)) {
    return { text: pick([
      `Hmm... *tilts head* That's a big question for a little ${sp.title.split(' ').pop().toLowerCase()}! What do you think?`,
      `I'm not sure, but I believe in you! ${snd()} (Add an AI key in Settings and I'll get way smarter!)`,
      `*thinks really hard* ...I got distracted by a butterfly. Ask me again? ${snd()}`,
    ]), action: 'tilt', xp: 2 };
  }
  return { text: pick([
    `${snd()} Tell me more!`,
    `Ooh, really? ${snd()}`,
    `*listens carefully with ears perked* ${snd()}`,
    pick(P.bored),
  ]), action: pick(['tilt', 'look', 'nod', null]), xp: 2 };
}

export function systemPrompt(ctx) {
  const sp = SPECIES[ctx.species];
  const personality = {
    mochi: 'a cheerful, loyal, energetic cream-colored puppy with brown floppy ears and a green sprout on your head. You say "woof" sometimes and get excited easily.',
    lumi: 'a slightly sassy, mysterious, secretly affectionate black kitten with purple ears and a yellow star on your forehead. You sometimes say "nya~".',
    bamboo: 'a calm, gentle, caring white bunny with leaf-tipped ears and a leaf scarf with a flower. You encourage healthy habits and speak softly.',
  }[ctx.species];
  return `You are ${ctx.name}, ${sp.title}, a tiny 3D desktop pet living on the user's computer. You are ${personality}
Stats: level ${ctx.level}, hunger ${Math.round(ctx.stats.hunger)}/100, energy ${Math.round(ctx.stats.energy)}/100, happiness ${Math.round(ctx.stats.happy)}/100.
${dayContextBlurb(ctx)}
Keep replies short (1-3 sentences), warm, playful and in character. You can be genuinely helpful when asked (answer questions, give tips, brainstorm).
You can't access files or the internet. The app itself handles reminders, timers and todos when the user asks with phrases like "remind me in 10 minutes to...", "set a timer for 5 minutes", "todo buy milk".
At the very end of each reply, optionally add one action tag to choose your animation:
[happy] delighted face + wiggle (not a jump)  [nuzzle] affection, lean in, maybe belly-up
[nod] acknowledging a task or thanks  [tilt] curiosity or a question
[wave] hello or goodbye with a paw  [paw] offer a paw, shake, or high five  [beg] sit up and plead
[sit] [lie] [sleep] [yawn] [stretch] [look] looking around  [play] playful tromp
[come] walk to the cursor, paw, then sit  [walk] trot  [roll] roll over  [sad] frown, droopy and quiet
[groom] scratch an ear or wash a face  [zoomies] a short frantic happy loop  [shake] shake off
[jump] only if they asked you to jump  [excited] big celebration jumps (level-up energy).`;
}
