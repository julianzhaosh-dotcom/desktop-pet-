# AI Desktop Pet 🐶🐱🐰

A 3D AI pet that lives on your desktop. It wanders around and sleeps, chats with you, helps with small tasks, opens 5 free cards a day, wears the gear you equip, chases daily goals, and duels other pets — against the computer or live against a friend, instantly on both screens.

Pets: **Mochi the Cloud Pup**, **Lumi the Star Kitten** and **Bamboo the Leaf Bunny**: sculpted, rigged chibi 3D characters that match the reference art. Each has a soft gradient toon shader, rim light, clean outlines, glossy eyes with a small catchlight that blink, a tighter contact shadow, a tiny sparkle when they are Loved, a soft dusk/dawn tint, and procedural animation for every pose (idle breathing, sit, lie, curled-up sleep, walk, run, jump, play, curious head tilt, a real frown when sad, a waving paw, zoomies, and more).

### How the pets are made (`art/`)
- `art/build_pets.py` is a headless **Blender 4.2** script. It sculpts each pet as smooth-blended signed-distance shapes, turns them into a mesh with marching cubes, decimates them symmetrically, paints soft vertex-colour gradients, uses the SDF for smooth normals, adds the eyes, nose, mouth, blush and accessories as decals that follow the head's curve, and skins everything to an armature (root, body, head, ears, 4 legs, tail chain). Each pet is exported as a GLB of about 0.8 to 1 MB.
- `art/build_gear.py` sculpts every piece of gear in the same cute chibi style (smooth shapes, gold trim, rounded blades, puffy shields). Head items have **per-species variants**: helmets and wizard hats have ear holes so Lumi's and Bamboo's tall ears poke through cleanly (and Mochi's floppy ears hang out the sides), while crowns sit on the forehead as tiaras rather than intersecting the ears. Equipping any head item (leaf cap, helmet, wizard hat or crown) tucks away Mochi's sprout, Lumi's forehead star and Bamboo's leaf clip so nothing pokes through, and helmets and hats slightly tuck ear motion so the ears stay inside the holes.
- `art/embed.py` embeds the pet and gear GLBs into `src/renderer/assets/petGlb.mjs` and `gearGlb.mjs`, because the app runs from `file://`.
- `src/renderer/petModel.mjs` loads them with three.js `GLTFLoader` (vendored in `src/renderer/vendor/`). It renders pets with a custom skinned toon shader and an inverted-hull outline, and drives the bones from the same pose parameters the brain and duel code already produce. Gear attaches to the head and body bones with per-species offsets, and is tinted from each item's colour.
- To rebuild: `blender -b --python art/build_pets.py -- art/out && blender -b --python art/build_gear.py -- art/out/gear.glb && python3 art/embed.py`. For preview renders, use `art/views.sh out.png` and `art/poses.sh out.png mochi lumi bamboo`.

---

## Install on a Mac (MacBook Air / Apple Silicon)

1. Download **`AI-Desktop-Pet-mac-arm64.zip`**. For an older Intel Mac, use `AI-Desktop-Pet-mac-x64.zip`.
   If you received the Apple Silicon zip as parts (`AI-Desktop-Pet-mac-arm64.zip.part-aa`, `-ab`, …), put them in one folder and rejoin them in Terminal: `cat AI-Desktop-Pet-mac-arm64.zip.part-* > AI-Desktop-Pet-mac-arm64.zip`. You can check any download against `SHA256SUMS.txt` with `shasum -a 256 <file>`.
2. Double-click the zip to unpack it, then drag **AI Desktop Pet.app** into **Applications**.
3. The app is **not notarized by Apple** (it has only an "ad-hoc" signature), so macOS blocks it the first time. Pick one of these:
   - **Right-click (or Control-click) the app → Open → Open.** On macOS 15 Sequoia and later: try to open it once, then go to **System Settings → Privacy & Security**, scroll down, click **Open Anyway** and confirm.
   - Or run this in Terminal:
     ```bash
     xattr -cr "/Applications/AI Desktop Pet.app"
     ```
     If macOS still says the app "is damaged", re-sign it on your Mac:
     ```bash
     codesign --force --deep -s - "/Applications/AI Desktop Pet.app"
     ```
4. The pet shows up on your desktop. The app has **no Dock icon**. Look for the **🐾 paw in the menu bar** at the top right: it opens the menu and has Quit.

The pet floats above every window and every Space, including full-screen apps. Clicks go through to whatever is underneath, except on the pet itself and on its panels.

## Windows
- `AI-Desktop-Pet-win-portable.exe`: a portable app with nothing to install. Double-click it. SmartScreen may warn you because the app is unsigned: click **More info → Run anyway**.
- `AI-Desktop-Pet-win-x64.zip`: unzip it and run `AI Desktop Pet.exe`.

## Linux
`chmod +x AI-Desktop-Pet-linux-x86_64.AppImage && ./AI-Desktop-Pet-linux-x86_64.AppImage`
(Transparency needs a compositing desktop such as GNOME, KDE or Xfce with the compositor turned on.)

---

## Controls

| Action | What happens |
|---|---|
| **Click** the pet | Boop: it gets excited and happier |
| **Rub** the cursor back and forth over the pet | Petting: hearts, happiness and XP |
| **Drag** the pet | Picks it up; it dangles and flails, then drops or gets tossed, lands, and shakes it off |
| **Right-click** or **double-click** the pet | Opens the pet panel |
| Tray / menu-bar 🐾 | Panel, Cards, Bag, Duel, Call Pet Here, Go Home, Set Home Here, Hide/Show, Calm mode, Tuck away in fullscreen, Follow the cursor, Settings, Quit |

### Desktop manners
The pet looks at the cursor while idle or sitting, and a pointer that lingers close gets a small reach or paw. You can turn on **Follow the cursor** in More (or the tray): it will trot over, paw, and settle — and if the pointer stays still it may nap, then startle awake when you move again. It never steals or imprisons the cursor.

If you leave it alone for a while it yawns and goes to sleep, then stretches and waves when you come back. A neglected pet may walk over once with a sad face, then back off; it will not spawn windows or get in the way of typing. A hungry mention works the same way: at most once, then quiet (feeding later allows one new mention). Care is never a punishment: duels are not weaker when your pet is hungry, and if all three cares are high your pet is Loved and earns a small XP bonus. **Calm mode** (tray or More) walks the pet to a saved home perch and tucks the wander and attention-seeking away. **Hide/Show** hides the pet completely and pauses the render loop so the app stays light on the battery. While the pet is asleep or in Calm mode, animation also runs at a slower pace.

It can sit on a window title bar, the menu bar, or the Dock, and it will ride a window when that window moves. It scoots off traffic lights, menu items and Dock icons so those clicks still reach the app underneath (clicks on those chrome spots also pass through if the pet is still overlapping). Walking off an edge, or tossing it off one, makes it tumble, land, shake it off, and maybe look briefly dizzy. **Tuck away in fullscreen** (on by default, tray or More) hides the pet when another app is fullscreen or fills the screen, then brings it back when you leave — it extends Hide, and does not replace Calm. On a Mac, sitting on the menu bar and Dock needs no extra permission. Sitting on *other apps' windows*, and noticing that an app has gone fullscreen, need optional **Accessibility** access (More explains how to grant it). This is read-only: the pet will never move or throw your windows. Without that permission, menu-bar and Dock sitting still work; fullscreen-tuck simply cannot see other apps.

**On a real Mac (not yet visually proven in this Linux build):** sitting and riding real app title bars, the live Dock (including magnification and auto-hide), menu extras, and the exact camera-housing width; click-through on real traffic lights; tuck when a real game or fullscreen app is frontmost; and the battery saving from pausing the loop, checked in Activity Monitor. Notch width is estimated from the built-in display size (not a hardcoded 180px) and is omitted on external displays. Title-bar height uses macOS's standard 28px bar; windows with tall toolbars may sit a few pixels off until measured on a Mac.

### Home, displays, and Focus
**Call Pet Here** (tray) still comes to the cursor — and now to the display the cursor is on. The overlay window covers the union of every connected display, so the pet can walk from one screen to another; each screen has its own floor, menu bar and Dock. **Go Home** and **Set Home Here** (tray or More) save a favourite perch: bottom-right of the desk, the Dock, the menu bar, a window title bar, or a exact spot. Calm mode walks there and sits.

**On a real multi-display Mac (not proven on this Linux/Xvfb box):** different scale factors, a notch on only the built-in panel, a menu bar on each screen, Spaces, Mission Control, physical bezels between monitors, and whether a single transparent always-on-top window spanning the union stays click-through correctly. This project implements the math (`getAllDisplays`, union bounds, per-display floors, cursor-display summon). The walkthrough clip on Xvfb uses a two-pane logical desktop inside one 1280×800 framebuffer, because that is the required clip size and the box has only one screen.

Timer and reminder **system** toasts stay silent, and they are skipped entirely when macOS Focus / Do Not Disturb appears to be on (best-effort: `Assertions.json` and the notification-center `doNotDisturb` default). If detection is unknown, the toast is still silent and the OS can filter it. In-app speech bubbles still appear; they do not steal focus. The app only focuses its window when you open a panel. Windows and Linux have no Focus detection unless you set `PET_FAKE_FOCUS=1` for tests.

### First session
On a brand-new install the app opens a **create your pet** step: pick a species base (Mochi, Lumi or Bamboo), name them, then mix **ears**, **face**, **coat color**, **accent** and **body shape**. Ears and faces are **authored mesh parts** swapped on the shared rig (not just bone-scale tweaks). Body shapes stay **proportion-safe** so the head never egg-stretches and paws stay readable. A live 3D front/¾ preview updates as you change each part (Idle / Smile / Frown to check expressions). Confirm with Meet…. Returning players skip this screen; existing saves keep working. Later you can **Customize look…** or **Invite a friend…** from More without wiping coins, items, cards or goals — each friend’s full look recipe is stored on the roster. A couple of extra coats/accents unlock through play; the first session already has a generous starter set.

After you adopt a pet, a short in-world tutorial walks you through booping, petting, opening the menu, drawing a card, feeding, a practice duel, and one desktop-manners beat (flick-toss or sit on the menu bar). Tips sit next to the pet (they never block the desktop). You can skip them at any time.

### Daily goals
Each local day you get five small goals, drawn from a slightly larger pool so the set rotates (pets, cards, a snack when hungry, a chat, a groom, sitting on a window, using a helper, or playing a duel). Playing a duel counts — winning is optional. They show as a strip under the panel tabs and as a full list on the Goals view (click the 🎯 chip in the header). Completing a goal grants coins and XP; finishing all five grants a bonus. Goals reset at midnight. The list stays small on purpose: it should not feel like homework.

Hunger, energy and happiness still go down slowly, and a tired or hungry pet will nap more and wander a little more slowly. They are never a punishment: duels are not weaker when your pet is hungry, and if all three cares are high your pet is Loved and earns a small XP bonus.

### Sound
Cute synthesized sound effects play for boops, petting, card flips, rare reveals, equipping, feeding, level-ups, duel hits/crits/wins/losses and UI clicks. Each species also has a short original chirp, plus soft SFX for waving, zoomies, and walking — sparse enough for an always-on desktop pet, and not a talkative narrator. A very soft optional background loop is off by default. Mute or set the volume in More → Sound.

### Panel tabs
- **Chat**: talk to your pet. Each species has its own personality. Helper commands:
  - `remind me in 10 minutes to stretch` (system notification and a speech bubble)
  - `set a timer for 25 minutes` / `pomodoro` / `cancel timer`
  - `todo buy milk`, `my todos`, `done 1`, `clear todos`
  - `what time is it`, `what is 12*7`, `tell me a joke`, `help`
  Chatting and helper tasks earn XP. Chat XP is capped per day. If you type your name in More, the pet can use it. It also knows today's cards left, the current daily goal, your last duel, and any running timer — but only mentions them when you ask. Replies stay short and on-device unless you add an AI key. The pet never volunteers unsolicited advice.
- **Cards**: 5 free draws per day, with a flip animation and 4 rarities (Common, Rare, Epic, Legendary). Cards give food, XP, coins or gear. Draws are deterministic per day, so restarting the app doesn't give you new ones.
- **Bag**: your 5 equip slots (Head, Weapon, Shield, Back, Charm), food and gear. Equipped gear **shows on the 3D pet** as sculpted chibi models: helmets, crowns, wizard hats, swords, hammer, staff, shields, capes, wings, shades, bell, amulets. Hats are fitted per species so ears do not clip through. Feed your pet from here.
- **Shop**: spend in-game coins (from cards and duels) on food or a random Gear Capsule. No real money.
- **Duel**: your stats, power, skills, win streak and season record. Fight an AI pet (Easy / Even / Hard) or play a friend (join code or Find anyone). Before a bout you can pick a stance — Steady (the familiar default, same seed-and-replay as before), Swift (a little quicker, a little less guarded), or Guard (a little sturdier, a slightly softer hit). Stances are applied when the fighter is built, so online fights stay fair. An optional Cheer is cosmetic only (a hop during the countdown) and does not change damage; there is no mid-fight clicking. After a fight you get a short reward screen. Losing never costs you anything.
- **Album**: a collection page for gear you've found (for example, 12 / 21), plus titles, colorways and idle bits that unlock through play — never for sale. After level 8, when skills have all unlocked, this is where progression stays visible. The XP curve does not get steeper.
- **Tasks**: focus timer, reminders and a todo list.
- **More**: your roster of friends (Mochi, Lumi and Bamboo — one on the desktop at a time; inviting or switching never resets coins, items or cards), your name (for chat), a saved home perch, rename, pet size, sound and volume, desktop manners (calm mode, follow the cursor, window sitting, nap when you're away, tuck away in fullscreen), a short note on multi-display and Focus, optional AI brain settings, the duel server URL (including your LAN address if you host), quit.

### Stats and growth
Hunger, Energy and Happiness go down over time. Energy comes back while the pet sleeps, and it naps on its own when tired. Feed it, pet it and play with it. Leveling up raises its stats and unlocks skills: the species skill at Lv.3, Second Wind at Lv.5, and Focus at Lv.8. After that, titles, colorways and idle bits unlock as you keep playing, and found gear fills the Album. You can invite the other two species to a shared roster without wiping your save.

## AI brain (optional)
The pet has a built-in offline brain, so it works without an API key. For smarter chat, enter any **OpenAI-compatible** endpoint in **More → AI brain** (base URL, key, model), or set these environment variables:
```
OPENAI_API_KEY=...            # or PET_LLM_API_KEY
OPENAI_BASE_URL=https://api.openai.com/v1   # or PET_LLM_BASE_URL (Ollama: http://localhost:11434/v1)
PET_LLM_MODEL=gpt-4o-mini
```
Reminders, timers and todos are always handled on your computer, even when an AI key is set.

---

## Duels

**Combat** (`src/shared/combat.mjs`) is a deterministic, seeded simulation. Fighters take turns based on speed (ATB gauge), with damage reduced by defense, crits, dodges, skills (Cloud Pounce, Starfall, Leaf Storm) and passives (Fluffy Guard, Nine Lives, Photosynthesis, Second Wind, Focus). The same fighters and seed always produce exactly the same fight on every computer. Stats are always **recalculated from species, level and gear**, so a client can't send fake numbers. The arena camera is a fighting-game 3/4-front view: both pets stay faced slightly toward the camera throughout a lunge, so you never mostly see a back, and hit flashes are a soft pink rather than a hard red.

**Rewards:** the winner gets coins plus XP, and sometimes a piece of gear. The loser gets a small amount of coins and XP and **never loses anything**. (Wagers don't exist yet, so nothing can be lost.)

Move names (Paw Swipe, Star Scratch, Hop Kick, plus each species skill) are announced in the arena, hits are timed with sound, and your win streak plus a monthly season record show on the post-duel reward screen.

### How two people duel

1. One computer hosts the server (free, no account):
   - In the game: **Duel → Host on this computer**. The Settings and Duel tabs then show a connect URL such as `ws://192.168.1.23:8787`.
   - Or, from a terminal in this project: `npm run server` (listens on `ws://0.0.0.0:8787`; change the port with `PORT=9000 npm run server`). The terminal prints every LAN address.
2. Both players open **Duel** and enter that URL (the host can leave `ws://localhost:8787` if they hosted in-app, or use the printed LAN URL from another machine).
3. Either:
   - Player A clicks **Create room** and reads out the 4-letter join code. Player B types it and clicks **Join**.
   - Or both click **Find anyone** to be paired in the order they queue.
4. The server picks a seed, simulates the fight, and sends the same seed, result and start time to both apps. Each app replays the fight locally, so it plays at the same moment on both screens. If a client blips, it reconnects and asks the server to resend the cached replay (kept for a few minutes). You never need a wager; the loser loses nothing.

On a LAN, allow TCP port 8787 through the host's firewall if friends cannot connect. Over the internet, run the server on any small VPS you already have and use `wss://` behind a TLS proxy. This project does not create or require paid hosting.

---

## Development
```bash
npm install
npm start                 # run the app (Electron)
npm test                  # unit tests: combat sim, cards, chat parser, quests, join codes, two-client server test
npm run server            # duel server (prints LAN URLs and accepts join codes)
./scripts/shots.sh        # automated screenshot tour under Xvfb (Linux)
./scripts/v5-shots.sh     # onboarding, daily goals, duel reward flow, desktop pet
./scripts/online-e2e.sh   # two real app instances duel via the server under Xvfb
./scripts/package-mac.sh  # build macOS arm64 + x64 zips (ad-hoc signed with rcodesign if installed)
npm run dist:win          # Windows portable exe + zip
npm run dist:linux        # Linux AppImage
```

Layout:
```
src/main/        Electron main: transparent always-on-top overlay, click-through, tray, save, AI proxy
src/renderer/    Three.js overlay (app.mjs), procedural pets (petModel.mjs), behaviour (petBrain.mjs),
                 panel UI (ui.mjs), duel arena + online client (duel.mjs)
src/shared/      Pure logic shared by app, server and tests: rng, items, pets, cards, combat, chatbot
server/          WebSocket duel server
test/            node:test unit + integration tests
```

Save file (JSON): `~/Library/Application Support/AI Desktop Pet/pet-save.json` (macOS), `%APPDATA%\AI Desktop Pet\pet-save.json` (Windows), `~/.config/AI Desktop Pet/pet-save.json` (Linux). Tray → *Open Save Folder* opens it.

## Art pipeline (v4 visual polish)

- Gear is sculpted in Blender 4.2 headless: `blender -b --python art/build_gear.py -- art/out/gear.glb`
  (set `GEAR_ONLY=crown,wings` to rebuild a subset), then `python3 art/embed.py` to embed GLBs.
- Every tier has its own model variant (`variant` in `src/shared/items.mjs`): twig/steel/dragon swords,
  pot-lid/oak round shields, knight/aegis heater shields, hero/night/phoenix capes.
- Bag, shop, card and loot icons are live 3D thumbnails rendered by `src/renderer/thumbs.mjs`.
- Preview renders: `./art/v4_shots.sh <outdir>` then `python3 art/v4_compose.py <outdir> screenshots/v4-gear-sheet.png`.
- In-app screenshots: `SHOT_DIR=/tmp/shots ./scripts/shots.sh [mochi|lumi|bamboo]`.
