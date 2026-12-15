import type { Day, Unit } from './dates';

export type FixedSchedule =
  | { mode: 'fixed'; freq: 'daily' }
  | { mode: 'fixed'; freq: 'weekly'; weekdays: number[] } // 0 = Sunday
  | { mode: 'fixed'; freq: 'monthly'; day: number } // 1-31, clamped to the month's last day
  | { mode: 'fixed'; freq: 'yearly'; month: number; day: number }; // month 0-11

export type AfterSchedule = { mode: 'after'; every: number; unit: Unit };

/** A single date (e.g. passport expiry) with a warning period before it. */
export type OnceSchedule = { mode: 'once'; date?: Day; warn: number; warnUnit: Unit };

/** By usage, e.g. every 5,000 km. The due date is predicted from the readings you log. */
export type CountSchedule = { mode: 'count'; every: number; unit: string };

export type Schedule = AfterSchedule | FixedSchedule | OnceSchedule | CountSchedule;

export interface Reading { day: Day; value: number; }

export type BlockType = 'text' | 'photo' | 'number' | 'choice' | 'date' | 'note' | 'repeat';

export interface BlockBase { id: string; label: string; }
export interface TextBlock extends BlockBase { type: 'text'; }
export interface PhotoBlock extends BlockBase { type: 'photo'; }
export interface NumberBlock extends BlockBase { type: 'number'; unit?: string; }
export interface ChoiceBlock extends BlockBase { type: 'choice'; options: string[]; }
export interface DateBlock extends BlockBase { type: 'date'; }
export interface NoteBlock extends BlockBase { type: 'note'; }
export interface RepeatBlock extends BlockBase {
  type: 'repeat';
  /** How often. TaskState.schedule may override it (e.g. a one-off date). */
  schedule: Schedule;
  /** Reminder time 'HH:MM'; falls back to the app setting. */
  time?: string;
  /** Several times on the day it's due (e.g. twice a day: ['08:00', '20:00']). */
  times?: string[];
  emoji?: string;
}
export type Block = TextBlock | PhotoBlock | NumberBlock | ChoiceBlock | DateBlock | NoteBlock | RepeatBlock;

export interface List {
  id: string;
  name: string;
  emoji: string;
  color: ColorKey;
  /** The name block, plus starter blocks for the first item added. */
  blocks: Block[];
  /** The text block used as each item's name. */
  titleBlockId: string;
  /** Which template it came from ('plants', 'car'…), for block suggestions. */
  kind?: string;
  /** Word for one item, e.g. 'plant' -> '+ Add plant'. */
  itemWord?: string;
  createdAt: string;
  order: number;
}

export interface TaskState {
  /** The next date was picked by hand: changing how often keeps it. Cleared once it's done or skipped. */
  nextPinned?: boolean;
  /** Per-item override of the block's schedule. */
  schedule?: Schedule;
  /** Per-item override of the reminder time. */
  time?: string;
  /** Per-item override: several times on the day it's due. */
  times?: string[];
  /** How many of the due day's times are already done. */
  doneSlots?: number;
  /** Next day the task needs doing; null = nothing scheduled (one-off done or no date set). */
  nextDue: Day | null;
  /** Day the current cycle started (last done/skip, or when it was set up). Drives the condition bar. */
  periodStart: Day;
  lastDone?: string; // ISO timestamp
  snoozedUntil?: number; // epoch ms
  paused?: boolean;
  /** Count mode: the reading when it was last done. */
  doneAt?: number;
  /** The usual amount it costs (a bill, a vet visit). Logged when it's done. */
  amount?: number;
  /** Count mode: logged readings, oldest first (last ~12 kept). */
  readings?: Reading[];
}

export interface Item {
  id: string;
  listId: string;
  /** Avatar when there's no photo; falls back to the list emoji. */
  emoji?: string;
  /** This item's own blocks (not the name block, which the list owns). */
  blocks: Block[];
  values: Record<string, unknown>; // blockId -> value (photo blocks hold a photo id)
  tasks: Record<string, TaskState>; // repeat blockId -> state
  createdAt: string;
  /** Kept with its history but hidden and silent (e.g. a plant that died). */
  archived?: boolean;
}

export interface Completion {
  /** Logged afterwards for an earlier day, so the time of day isn't known. */
  noTime?: boolean;
  id: string;
  itemId: string;
  blockId: string;
  at: string; // ISO timestamp
  /** 'cost': money spent outside any task (a sick-pet vet visit); blockId is '' and label says what for. */
  kind: 'done' | 'skip' | 'cost';
  /** For a cost: what it was for. */
  label?: string;
  /** The due day it was done for, to measure on-time. */
  dueWas?: Day | null;
  note?: string;
  /** Count mode: the reading when done. */
  reading?: number;
  /** What it cost this time. */
  amount?: number;
  /** Snapshot so undo can restore the task exactly. */
  prev?: TaskState;
}

export interface Settings {
  reminderTime: string; // 'HH:MM'
  quietStart: string | null;
  quietEnd: string | null;
  notifications: boolean;
  deviceId: string;
  serverUrl: string;
  name: string;
  theme: 'system' | 'light' | 'dark';
  /** Holiday mode: no reminders before this day. */
  vacationUntil?: Day | null;
  /** Money symbol, '$' by default. */
  currency?: string;
  /** When a backup was last saved from this phone. */
  lastBackupAt?: number;
  lastSyncAt?: number;
  lastSyncError?: string;
}

export interface AppData {
  version: 1;
  lists: List[];
  items: Item[];
  completions: Completion[];
  settings: Settings;
}

export const COLORS = {
  green: { bg: '#e3f0d9', dark: '#2f3d27', ink: '#4f7a3f' },
  peach: { bg: '#fde3cf', dark: '#43302a', ink: '#b5653a' },
  lavender: { bg: '#e6e1f7', dark: '#34304a', ink: '#6a5bb0' },
  sky: { bg: '#d9ebf5', dark: '#263a45', ink: '#3b7ea6' },
  butter: { bg: '#f6e7b8', dark: '#433a22', ink: '#9a7a1c' },
  rose: { bg: '#f8dbe2', dark: '#45293a', ink: '#b04a68' },
  mint: { bg: '#d4f0e8', dark: '#22403a', ink: '#2f8a72' },
  sand: { bg: '#eee3d3', dark: '#3e352a', ink: '#8a6d48' },
} as const;
export type ColorKey = keyof typeof COLORS;
