# Repeat Reminder App — Design

Date: 2026-12-10
Status: owner said to proceed (2026-12-10); open questions settled by the assistant as noted

## 1. Intent and why

The owner wants an app to keep track of things that repeat (watering plants, giving a pet flea medicine, changing bedsheets, renewing a passport) and to be reminded when they're due.

What makes it different: **users build their own lists from blocks (slots)**. Each list (for example "My Plants") has blocks such as Name, Photo, "Water every…" and Sunlight. Adding an item to the list then just means filling in those slots. It has to be **flexible** (any kind of list) and **quick to add to** (a new plant takes seconds).

Path: **start as the owner's own app (A), built so it can become a public App Store / Play Store app later (B).**

The owner uses an **iPhone**, has **no Mac** and no Apple developer account, and works on **Windows**. Their other app (`D:\Apps\KoreanLearningApp`) is a Vite + TypeScript PWA hosted free on GitHub Pages and added to the iPhone home screen. This app follows the same setup.

## 2. Goals, non-goals, anti-goals

### Goals (v1)
- Create lists from **blocks**, either starting from a **template** (Plants, Pets, Home chores, Car, Medication, Bills & renewals) or from blank.
- Add, edit and remove blocks on an existing list ("Edit blocks").
- Add an item by filling its slots. Repeat blocks come **pre-filled with the list's default** (e.g. "Water every 7 days"), so for a typical item the user types a name and taps Save.
- A **Today** screen with three sections: overdue, due today and coming up, across all lists.
- **Mark done** with one tap. The next due date is recalculated and the completion is logged.
- **Snooze** (until later today or tomorrow) and **skip** (move to the next due date without logging it as done).
- Show how soon something is due with a **condition bar** that drains as the task comes due and goes red when late (style B).
- **Reminders as phone notifications on the iPhone while the app is closed**, sent through Web Push from a small free server.
- History: when each task was done.
- Works offline. Data is stored on the device.
- Export and import of all data as a JSON file, as a backup.

### Non-goals (v1)
- Accounts, login, and sync between devices. These come with B.
- Sharing lists with other people (households). Later.
- Repeats counted by a number such as "every 5,000 km". Later; the data model leaves room for it (see 5.3).
- App Store / Play Store builds. Later, through Capacitor.
- AI or natural-language quick add (typing "Monstera water every 7 days"). Later.
- Calendar view. The tab is reserved in the mockup but not built in v1.

### Anti-goals (a failure even if it technically works)
- **Adding things feels like filling in a form.** If a new item takes more than a few taps after the list exists, the design has failed.
- **Building a list feels like programming.** Blocks must feel like stacking simple cards, not like designing a database.
- **Missed tasks pile up and make the user feel guilty.** Overdue items show clearly but calmly. There's one nag a day, not a flood, and skipping is easy.
- **Reminders don't arrive.** A reminder app whose reminders silently fail is worse than none.

## 3. Constraints
- iPhone, Safari, installed to the home screen. Web Push on iOS works only for **home-screen web apps on iOS 16.4+**, and only after the user grants permission from a tap inside the app.
- Free to run: GitHub Pages for the app, a free tier for the push server.
- The owner works on Windows with no Mac.
- It must stay portable to Capacitor (iOS/Android) without a rewrite.

## 4. Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| **PWA (Vite + TypeScript) + small push server** | Same setup as the owner's Korean app, free, no Apple account needed. Reminders need a server because a web app can't schedule notifications by itself. The server is also where B's accounts and sync will go. | **Chosen** |
| Expo (React Native) phone app | Phone-scheduled notifications with no server. On iPhone without the $99/yr account, though, it only runs inside Expo Go, which is awkward for daily use. | Rejected for now |
| Flutter | Same as Expo but in Dart, a different language from a future TypeScript server. | Rejected |
| PWA with no server | Simplest, but reminders only appear when the app is opened. | Rejected: breaks the core purpose |

The owner picked the PWA + push server direction and approved it with the B path in mind (Capacitor later).

**Visual style:** the owner picked **B — Soft & Friendly** from four mockups (`design/style-options.html`): a warm cream background, rounded pastel cards with one colour per list, an emoji or photo avatar, a draining condition bar, big round tick buttons, a rounded font, and a bottom tab bar with a central "+" button.

## 5. How it works

### 5.1 Screens
1. **Today**: a greeting, a count of things due today, "Needs you now" (overdue first, then due today), and "Coming up" (the next 7 days). Each card shows the item avatar, "Task Item" (e.g. "Water Basil"), the condition bar, a due label ("1 day late", "Today", "In 2 days") and a round tick. Tap the tick to mark it done, with a satisfying animation and an undo toast. Long-press or swipe a card to snooze or skip. Tap the card to open the item.
2. **Lists**: a grid of the user's lists. Each shows its colour, emoji, name and a count of items due.
3. **List view** (e.g. My Plants): item cards with their slot values as chips (💧 Every 2 days, ☀️ Bright), the condition bar and a tick. An "+ Add plant" card at the bottom shows the slots inline for fast adding. Top right: **Edit blocks**.
4. **Item view**: all slot values, each repeat task with its next due date, and a done/skip/snooze button and history ("Watered 3 Dec, 26 Nov…"). Plus edit and delete.
5. **Block editor** (new list or Edit blocks): the list name, emoji and colour, then the blocks stacked as cards. "+ Add block" opens a picker of block types. Blocks can be dragged to reorder, renamed and deleted.
6. **Template picker** (the "+" button → New list): template tiles plus "Start blank".
7. **Settings / Me**: notification on/off and permission status, default reminder time, quiet hours, backup export/import, about.

The **central "+"** opens a sheet: "Add to a list…" (pick a list, then the quick-add slots) or "New list".

### 5.2 Block types (v1)
| Block | Holds | Notes |
|---|---|---|
| Text | short text | One Text block per list is the **title** (the item's name). |
| Photo | one image | Stored on the device, resized. Shown as the avatar when present, otherwise the list emoji. |
| Number | number + optional unit | e.g. Pot size (cm) |
| Choice | one of the user-defined options | e.g. Sunlight: Low / Medium / Bright |
| Date | a date | e.g. Bought on, Birthday |
| Note | long text | |
| **Repeat** | a task with a schedule | Creates reminders. A list can have several (Water, Fertilize). |

### 5.3 Repeat block
A repeat block has a **task name** ("Water") and a **schedule mode**:
- **After done**: "every N days/weeks/months *after I last did it*". The next due date is counted from the completion. This is the default and the right fit for plants and chores.
- **Fixed calendar**: "every Monday", "every month on the 1st", "every year on 3 Mar". The next due date follows the calendar regardless of when it was done. Fits bills, birthdays and medication days.
- **One-off with early warning**: a single date (e.g. passport expires 2027-06-01) with "remind me N weeks/months before". Fits renewals.

The block defines the **default** schedule for the list. Each item can override it (Basil every 2 days, Monstera every 7). Leave room for a future **"by count"** mode (every 5,000 km). Store the mode as an open enum, not a boolean.

**Missed fixed-calendar occurrences are collapsed** (anti-guilt): however many are missed, there's one overdue card. Done or Skip moves it to the next calendar occurrence after today. History records only what was done or skipped, never "missed".

**More than one time a day** (e.g. medication at 08:00 and 20:00) means two repeat blocks ("Morning dose", "Evening dose"), each with its own time. The Medication template ships with one daily "Take" block, and the user adds a second if needed. v1 has one reminder time per task.

**A brand-new item's schedule:**
- *After done*: the quick-add card shows a small "Last done: Today" chip. It can be changed to Yesterday, a week ago, a picked date, or "Never" (meaning due today). The first due date is last done + interval.
- *Fixed calendar*: uses the list block's default anchor (e.g. "monthly on the 1st"). It can be changed per item in the item view.
- *One-off*: the quick-add card shows a date slot for that block. It's optional. When left blank, the task shows "Set a date" and makes no reminders.

When a repeat block is added to a list that already has items, every existing item gets that task with the default schedule, first due **today + interval** (not overdue straight away).

### 5.4 Condition bar
How full it is = time elapsed ÷ interval since the last due reset. Green → amber past 60% → red once overdue (shown full and red). Fixed-calendar tasks measure from the previous occurrence. One-off tasks measure from the "remind before" start.

### 5.5 Reminders
- Each task is reminded on its due date at the **default reminder time** (setting, default 09:00 local). Tasks can override this (e.g. medication at 08:00). There's one time per task; see 5.3 for twice-daily.
- **Overdue:** one reminder a day at the reminder time until the task is done, skipped or snoozed. No more often.
- If several things are due at the same time, they're **grouped into one notification** ("3 things today: Water Basil, Water Monstera, Flea medicine Max").
- Quiet hours: nothing is sent during them, and anything due is moved to the end of quiet hours.
- Tapping the notification opens the Today screen.

**Mechanism:** the app keeps a small server informed of upcoming reminder times.
- On permission grant, the app creates a Web Push subscription and registers it with the server under a random **device id** (no account).
- Whenever schedules change (done, skip, snooze, edit), and on every app open, the device works out **every reminder it expects to send in the next 60 days**, assuming nothing gets done. That includes the daily overdue nags, repeating fixed-calendar occurrences, and quiet-hours shifts. Reminders that fall at the same time are **grouped on the device** into one notification with its text already written. The device uploads the whole set, which **replaces** that device's previous set on the server. This keeps the server dumb and lets reminders keep arriving even if the app isn't opened for weeks. If it's closed for longer than 60 days, reminders stop. Accepted for v1.
- The server runs on a timer every 5 minutes, sends any due pushes, and deletes the sent entries.
- The server stores only device id, push subscription, and (time, title text) pairs. No list contents beyond the notification text.

Server: **Cloudflare Workers + Cron Trigger + D1 or KV** (free tier), written in TypeScript. This is the builder's choice if a comparable free host fits better.

### 5.6 Data and storage
- On the device in **IndexedDB**, accessed only through one storage module (interface: lists, items, completions, settings). Later, B swaps or extends this module for cloud sync.
- Notifications go through one **notifier module**: Web Push via the server today, Capacitor local notifications later.
- Core logic (next due date, condition bar, grouping reminders) is pure TypeScript with no DOM, and is unit tested.
- Rough model: `List {id, name, emoji, color, blocks[]}`, `Block {id, type, label, config}`, `Item {id, listId, values{blockId→value}, tasks{blockId→TaskState}}`, `TaskState {schedule override, lastDone, nextDue, snoozedUntil}`, `Completion {itemId, blockId, at, kind: done|skip}`. IDs are random UUIDs so data can sync later.
- JSON export/import of everything (photos as data URLs).

### 5.7 Templates (v1)
- 🌱 **Plants**: Name, Photo, Water (after done, 7 days), Fertilize (after done, 1 month), Sunlight (Low/Medium/Bright)
- 🐶 **Pets**: Name, Photo, Flea medicine (fixed, monthly), Vet check-up (fixed, yearly), Birthday (date)
- 🏠 **Home chores**: Name (e.g. Bedsheets), Repeat "Do it" (after done, 1 week), Room (choice)
- 🚗 **Car**: Name, Oil change (after done, 6 months), Insurance renewal (one-off, warn 1 month before)
- 💊 **Medication**: Name, Dose (text), Take (fixed, daily), Refill (after done, 30 days)
- 🧾 **Bills & renewals**: Name, Amount (number), Pay (fixed, monthly), Note

The Pets template has no "Feed" task, since a daily feeding reminder is noise for most people. Users can add one.

### 5.8 Style B rules
Cream background `#fbf6ee`, dark brown text `#3a3226`, rounded system font (`ui-rounded`, falling back to Nunito). A pastel colour per list from a fixed palette (green, peach, lavender, sky, butter, plus 3 more). Cards with a 24px radius, a 16px-radius avatar tile, a condition bar 8px high with green/amber/red fills. A white bottom tab bar with Today · Lists · ＋ · Calendar (hidden in v1) · Me. Generous tap targets (≥ 44px). Dark mode: a warm dark version of the same palette, following the system setting. Everything should look at home on an iPhone home screen (safe areas, standalone display, an app icon).

## 6. Decisions made by the assistant (owner may override)
- One-tap Done with an undo toast, rather than a confirmation dialog.
- Default reminder time 09:00; one overdue nag a day.
- "Coming up" covers 7 days.
- Template contents in 5.7.
- New repeat blocks on existing items start at today + interval.
- Cloudflare Workers as the push server.
- English only in v1.

## 7. Left to the builder
- Framework choice inside the PWA (plain TypeScript vs. a small UI library such as Preact or Svelte), as long as it stays Capacitor-friendly and light.
- Exact animations, icons, empty states and onboarding copy.
- Image resizing details and storage limits.
- Test tooling: Vitest is suggested, matching the owner's other project.
- Deployment scripts: GitHub Pages for the app (like the Korean app) and Wrangler for the Worker.

## 8. Added after v1 (2026-12-10, second round)
The owner asked for more functions. The assistant chose these:
- **By-usage repeats** (`mode: 'count'`, e.g. every 5,000 km). Readings are logged per item and shared by tasks with the same unit. The due date is predicted from the average usage of the last ~6 months. It's due straight away once the count is passed. Done asks for the reading. Today nudges for a reading when the last is >30 days old. The Car template now uses km for oil change and tyre rotation.
- **Calendar tab**: a month grid with dots per list colour for projected due days (assuming on-time completion; overdue tasks sit on today), plus ticks for days with completions. Tap a day for its list.
- **History & stats** (Me → History): completions grouped by day, filter by list, notes. Stats: done this week / 30 days, % on time (completion day ≤ `dueWas`), day streak, most-done tasks.
- **Notes** on completions; "Done + note". Tap a history entry to edit or remove it.
- **Do all due** in a list (one undo for all). Count tasks are excluded because they need a reading.
- **Holiday mode** (`settings.vacationUntil`): reminders are held until that day, and Today shows a banner.
- **Archive** (hidden, silent, history kept, restore starts fresh), **duplicate**, **sort** (due / A–Z / new, remembered per list), **global search**, **reorder lists**.
