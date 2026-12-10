# Repeat Reminder

Keep track of things that repeat (watering plants, flea medicine, changing bedsheets, paying bills, renewing a passport) and get a reminder on your phone when they're due.

- **Build each item from blocks.** Add a plant, then give it blocks like 💧 Water every 7 days, a photo or a note. A new plant starts with the blocks of the one before it, and its page shows one history of everything done.
- **Quick to add.** Once a list exists, a new item is a name plus one tap. Its schedule comes from the list, and each item can have its own later.
- **Four kinds of repeat:**
  - *after done*: "every 7 days after I last watered it"
  - *on dates*: daily, weekly on Mon/Thu, monthly on the 1st, yearly
  - *one date*: a passport expiry, with a reminder months before
  - *by usage*: "oil change every 5,000 km". Log the odometer now and then; the app works out how fast you drive and predicts the date
- **Today screen** with what's late, what's due and what's coming up. A bar empties as each thing comes due. Tap ✓ to mark it done, with Undo; or snooze or skip it.
- **Phone notifications** at your chosen time. If something is still not done, you get one reminder a day for a week, then one a week. Quiet hours are respected, and things due at the same time come as one notification.
- **Calendar** of what's coming up this month (assuming things are done on time) and what you did on past days.
- **History & stats**: everything done, with notes, how often it was on time, a day streak, and what you do most.
- **Notes** on any entry ("used half-strength feed"). Tap a history entry to add or edit one.
- **Do all due at once**, e.g. "✓ Water all 4" in a list.
- **Holiday mode**: no reminders until the day you're back.
- **Archive** items (kept with their history, but silent), **duplicate** them, **sort** a list (due / A–Z / new), **search** across every list, and **reorder** lists.
- Works offline, keeps your data on the phone, and can save/restore a backup file.

Style: *Soft & Friendly* (see `design/style-options.html`). The design doc is in `docs/superpowers/specs/2026-12-10-repeat-reminder-design.md`.

## How it fits together

```
iPhone (home-screen web app)                 Cloudflare Worker (free)
┌──────────────────────────────┐   upload    ┌──────────────────────────────┐
│ Lists, items, history        │ ──────────► │ This phone's next 60 days of │
│ (stored on the phone)        │  schedule   │ reminders (time + text only) │
│ Works out every reminder for │             │ Every 5 min: sends what's    │
│ the next 60 days             │ ◄────────── │ due via Web Push             │
└──────────────────────────────┘ notification └──────────────────────────────┘
```

A web app can't schedule notifications by itself while it's closed, so the small server sends them. The server only ever sees notification text such as "Water Basil" and when to send it. It never sees your lists.

| Folder | What's in it |
|---|---|
| `src/core` | Dates, schedules, the condition bar, the reminder plan, templates. Plain TypeScript, unit tested |
| `src/store` | Saving on the phone (IndexedDB), photos, backup |
| `src/notify` | Turning notifications on/off and uploading the reminder plan. Swap this file for Capacitor local notifications in an App Store build |
| `src/ui` | Screens (Preact) |
| `public/sw.js` | Service worker: offline use and showing notifications |
| `worker/` | The reminder server (Cloudflare Worker + D1 database) |

## Working on it (Windows)

```powershell
npm install
```
```powershell
npm run dev
```
Open http://localhost:5180. To try it on your iPhone over the same Wi-Fi, open the "Network" address Vite prints. Notifications only work on the published https version, though.

| Command | What it does |
|---|---|
| `npm test` | Runs all unit tests (schedules, reminder plan, data changes, push encryption, server) |
| `npm run build` | Type-checks and builds into `dist/` |
| `npm run icons` | Redraws the app icons in `public/` |
| `npm run vapid` | Makes the key pair the reminder server needs (once) |

## Put it on your iPhone

### 1. Publish the app (GitHub Pages, free)
1. Create a **public** GitHub repository, e.g. `repeat-reminder`, and push this folder to it.
2. In the repository: **Settings → Pages → Source: GitHub Actions**.
3. Wait for the green tick in the **Actions** tab. The app is then live at `https://YOUR-NAME.github.io/repeat-reminder/`.
4. On the iPhone, open that address in **Safari → Share → Add to Home Screen**.

The app already works at this point. Due things show on the Today screen. The next part adds phone notifications.

### 2. Set up the reminder server (Cloudflare, free, about 10 minutes)
You need a free Cloudflare account. Then, in a terminal:

```powershell
cd worker
```
```powershell
npm install
```
```powershell
npx wrangler login
```
```powershell
npx wrangler d1 create repeat-reminder
```
Copy the `database_id` it prints into `worker/wrangler.toml`. Then create the tables:
```powershell
npm run db:init
```
Make the signing keys (from the project folder, not `worker`), and follow the three `wrangler secret put` steps it prints. Run those inside `worker`:
```powershell
npm run vapid
```
For `VAPID_SUBJECT`, use `mailto:` followed by an email address you own. Apple may contact it if something is wrong. Then deploy:
```powershell
npm run deploy
```
It prints your server address, like `https://repeat-reminder.YOUR-NAME.workers.dev`. In `worker/wrangler.toml`, set `ALLOWED_ORIGINS` to your app's origin (e.g. `https://your-name.github.io`) and deploy again.

### 3. Connect them
Either:
- in the app, open **Me → Show server setting** and paste the server address, or
- in GitHub, add a repository **variable** `PUSH_SERVER` with the server address (Settings → Secrets and variables → Actions → Variables) and re-run the deploy, so it's built in.

Then, **in the app opened from the Home Screen**, go to **Me → Turn on reminders → Allow**, and tap **Send a test**.

## Later: App Store and Play Store
The plan is to wrap this same code with **Capacitor**:
- Replace `src/notify/push.ts` with Capacitor local notifications, so no server is needed for reminders.
- Swap `src/store/store.ts` for a cloud-synced version when accounts arrive.

App Store needs a $99/year Apple developer account and a Mac (or a cloud build service). Play Store needs a one-off $25.

## Known limits (v1)
- Data lives on one phone only, with no sync between devices. Use **Save backup** now and then.
- Reminders are uploaded for 60 days ahead. If the app isn't opened for over 60 days, they stop until it's opened again.
- Push timing is within about 5 minutes (the server checks every 5 minutes).
- One reminder time per task. For twice a day, add two repeat blocks (Morning dose, Evening dose).
- By-usage predictions need at least two readings on different days. Today reminds you to log one when the last is over 30 days old.
- Not built yet: sharing a list with family, a home-screen widget, sync between devices.
