# Blocks per item — simpler building blocks

Date: 2026-12-10 · Status: approved in chat ("Something like this")

## Why
Using the app felt complicated. The user thinks in this order: **add a plant → add blocks to it (Water, how often) → see a history of what was done**. Right now, blocks are set once for the whole list under "Edit blocks". Each plant page also has four buttons per task, the history scattered between those tasks, and stray fields such as "Number".

## Goals
- Blocks belong to each item. Basil can have Water every 2 days; Monstera can have Water and Fertilize.
- Adding an item asks only for a name. The new item starts with the blocks of the item added before it, and they can be changed.
- The item page reads top to bottom: blocks with one **Done** button each, then **＋ Add block**, then one **History** timeline for the item.
- Adding a block takes two steps: pick a block, then for a repeat block set how often.

## Non-goals
- No change to reminders, the push server, Today, Calendar or Me → History.
- No change to schedule types (after / fixed / once / by usage).

## Anti-goals
- Losing existing data. Current items keep their blocks, schedules and history.
- Making a list with many items tedious. Copying the previous item's blocks is what prevents that.

## Approaches
1. **Blocks per item (chosen by the user).** Matches how they described it, and each item can differ. Downside: more taps when there are many items; copying the previous item's blocks softens that.
2. Blocks per list (the current design), with only "how often" set per item. Fewer taps, but rigid, and it isn't how the user thinks about it.

## Design
- **Data:** `Item.blocks: Block[]` holds the item's own blocks; the name block is not one of them. `List.blocks` keeps the name block plus starter blocks, which are used only for the first item in a list. Task state, values and history stay keyed by `itemId + blockId`.
- **Migration** (on load and on backup import): an item without `blocks` gets a copy of its list's blocks, minus the name block, with the same ids. That keeps all history attached.
- **New item:** copy the blocks of the newest item in the list. Each copied repeat block takes that item's effective schedule and time, and a one-off date is cleared. If the list has no items yet, use the list's starter blocks. Values are not copied.
- **Block ops on an item:** add, rename/icon/time, move, remove. Removing a block also removes that item's history for it. "How often" edits the item's schedule through the existing per-task schedule.
- **List page:** cards show the name, the next job and its status, and the tick. Gone: the detail chips, the sort control, and "Edit blocks". "Edit blocks" is replaced by "Edit list" (name, word, icon, colour, delete). "Do all due" stays.
- **Item page:** header (picture, name, list) with ⋯ for rename, icon, duplicate, archive and delete. Each repeat block is a row with its status and a **Done** button; tapping the row opens a sheet with Done + note, Snooze, Skip, How often, Remind at, Next time, Pause, Name & icon, and Remove block. Info blocks (photo, note, number…) are inline fields. An "Edit" toggle shows ↑ ↓ 🗑 on every block. Then **＋ Add block** and a single **History** timeline (newest first, the first 10 shown, then "Show all"). Tapping an entry adds or edits its note or removes it.
- **Add block:** step 1 lists tasks used on this list's other items, common tasks (Water, Fertilize, Repot, Clean, Medicine, Check-up, Pay, Renew), a custom task, and info blocks. Step 2 for a task is name and icon, then how often, then Add.

## Left to the builder
Visual details, the exact common-task list, and copy text.
