# Blocks per Item Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move blocks from the list onto each item, and rebuild the list page, item page and add-block flow so the app reads "add plant → add blocks → see history".

**Architecture:** `Item.blocks` becomes the source of an item's tasks and fields. Existing data is migrated on load. Ops in `src/core/ops.ts` gain item-level block functions, and the list-level block functions are removed. The UI uses them on a rewritten item page.

**Tech Stack:** Preact 11, TypeScript 7, Vite 8, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-10-blocks-per-item-design.md`

## Global Constraints
- Never lose data: every existing item keeps its block ids, task state and completions after migration.
- Block ids are copied unchanged from list → item and from item → new item, so `lastDone` / `readings` options keyed by block id keep working.
- Removing the name block is impossible. `list.titleBlockId` is never part of `item.blocks`.
- Reminders, Today, Calendar and the push server behave exactly as before.

## Review Focus
- An old backup without `item.blocks` is imported → it is migrated, not rejected.
- A list whose newest item is archived → the new item still copies that item's blocks; any item counts.
- Copying a one-off ("once") block → its date is cleared, so the new item asks for its own date.
- Removing a block from one item → the other items' blocks and history with the same id stay untouched.
- A list with no items, created from Blank → the first item gets the list's starter blocks.

---

### Task 1: Data model, migration and item block ops

**Files:** Modify `src/core/types.ts`, `src/core/ops.ts`, `src/store/store.ts`. Test `src/core/blocks.test.ts` (new). Update `src/core/ops.test.ts`.

**Interfaces (produces):**
- `Item.blocks: Block[]`
- `repeatBlocks(x: { blocks: Block[] }): RepeatBlock[]`
- `migrateData(d: AppData): AppData`
- `starterBlocks(d: AppData, listId: string): Block[]`
- `addItemBlock(d, itemId, block, now?)`, `updateItemBlock(d, itemId, block)`, `removeItemBlock(d, itemId, blockId)`, `moveItemBlock(d, itemId, blockId, delta)`
- removed: `addBlock`, `updateBlock`, `removeBlock`, `moveBlock`

- [ ] Write tests in `blocks.test.ts`:
  - `migrateData` gives an item without blocks a copy of the list blocks minus the title, with the same ids, and leaves the completions alone.
  - A new item copies the newest item's blocks, using that item's own schedule (`task.schedule`) as `block.schedule`.
  - A copied once block has no `date`.
  - With no items, the first item gets the list starter blocks.
  - `addItemBlock` creates the task due one period from today.
  - `removeItemBlock` deletes only that item's value, task and completions.
  - `moveItemBlock` swaps positions.
  - Adding a block to item A doesn't change item B.
- [ ] Run `npx vitest run src/core/blocks.test.ts` and expect it to FAIL.
- [ ] Implement. `allTasks`, `findTask`, `logItemReading`, `setArchived` and `duplicateItem` (which copies `blocks`) read `item.blocks`. `addItem` builds `item.blocks = starterBlocks(...)`. `loadData` / `importBackup` call `migrateData`. Replace the list-block tests in `ops.test.ts` with item-block ones.
- [ ] Run `npm test` and expect all to pass.

### Task 2: UI rebuild

**Files:** Modify `src/ui/ItemView.tsx` (rewrite), `src/ui/ListView.tsx`, `src/ui/fields.tsx` (AddItemForm → name only, then go to the item page), `src/ui/BlockEditor.tsx` (→ list settings only: name, word, icon, colour, delete), `src/ui/parts.tsx` (Avatar reads `item.blocks`), `Calendar.tsx`, `History.tsx`, `NewList.tsx`, and `src/ui/styles.css`. Create `src/ui/AddBlock.tsx`.

**Interfaces (consumes):** Task 1 ops. **Produces:** `AddBlockSheet({ item, list, open, onClose })`.

- [ ] List page: card = avatar, name, next task with `TaskStatus`, ⋯, tick. Remove the chips and the sort control. The topbar shows "Edit list". "Do all" stays.
- [ ] Item page in this order:
  - header with ⋯ (rename, icon, duplicate, archive, delete)
  - archived banner
  - reading box(es)
  - a "Blocks" header with an "Edit" toggle (↑ ↓ 🗑)
  - repeat rows (emoji, label, schedule, status, Done); tapping a row opens a sheet with Done + note, Snooze, Skip, How often, Remind at, Next time, Pause, Name & icon, and Remove
  - info fields inline
  - ＋ Add block
  - History (first 10, then "Show all"; tapping an entry opens NoteSheet)
- [ ] AddBlock step 1:
  - tasks from other items in the list that aren't on this item
  - common tasks: 💧 Water, 🧪 Fertilize, 🪴 Repot, 🧽 Clean, 💊 Medicine, 🩺 Check-up, 💳 Pay, 📄 Renew
  - ＋ Custom task
  - info types
- [ ] AddBlock step 2: name and icon, `ScheduleEditor` for repeats, choice options for a choice, then Add.
- [ ] Run `npm run build` and expect no type errors.
- [ ] Check in the browser at 375×812:
  - add a plant
  - add a block to it
  - mark it done and see it in History
  - remove a block
  - edit list
  - existing data migrated
- [ ] Commit and push.
