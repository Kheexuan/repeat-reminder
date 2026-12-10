import type { Block, ColorKey, List, RepeatBlock } from './types';

export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);

type DistOmit<T, K extends keyof any> = T extends unknown ? Omit<T, K> : never;
export type BlockSpec = DistOmit<Block, 'id'> & { title?: boolean };

export interface Template {
  key: string;
  name: string;
  emoji: string;
  color: ColorKey;
  blurb: string;
  itemWord: string; // "plant" -> "+ Add plant"
  blocks: BlockSpec[];
}

export const TEMPLATES: Template[] = [
  {
    key: 'plants', name: 'My Plants', emoji: '🌱', color: 'green', itemWord: 'plant',
    blurb: 'Watering and feeding, counted from when you last did it',
    blocks: [
      { type: 'text', label: 'Name', title: true },
      { type: 'photo', label: 'Photo' },
      { type: 'repeat', label: 'Water', emoji: '💧', schedule: { mode: 'after', every: 7, unit: 'day' } },
      { type: 'repeat', label: 'Fertilize', emoji: '🧪', schedule: { mode: 'after', every: 1, unit: 'month' } },
      { type: 'choice', label: 'Sunlight', options: ['Low', 'Medium', 'Bright'] },
    ],
  },
  {
    key: 'pets', name: 'Pets', emoji: '🐶', color: 'peach', itemWord: 'pet',
    blurb: 'Flea medicine, vet visits and birthdays',
    blocks: [
      { type: 'text', label: 'Name', title: true },
      { type: 'photo', label: 'Photo' },
      { type: 'repeat', label: 'Flea medicine', emoji: '💊', schedule: { mode: 'fixed', freq: 'monthly', day: 1 } },
      { type: 'repeat', label: 'Vet check-up', emoji: '🩺', schedule: { mode: 'after', every: 1, unit: 'year' } },
      { type: 'date', label: 'Birthday' },
    ],
  },
  {
    key: 'home', name: 'Home chores', emoji: '🏠', color: 'lavender', itemWord: 'chore',
    blurb: 'Bedsheets, filters, cleaning — whatever keeps coming back',
    blocks: [
      { type: 'text', label: 'Chore', title: true },
      { type: 'repeat', label: '', emoji: '🧽', schedule: { mode: 'after', every: 1, unit: 'week' } },
      { type: 'choice', label: 'Room', options: ['Kitchen', 'Bathroom', 'Bedroom', 'Living room', 'Outside'] },
    ],
  },
  {
    key: 'car', name: 'Car', emoji: '🚗', color: 'sky', itemWord: 'vehicle',
    blurb: 'Servicing and renewals',
    blocks: [
      { type: 'text', label: 'Vehicle', title: true },
      { type: 'repeat', label: 'Oil change', emoji: '🛢️', schedule: { mode: 'count', every: 5000, unit: 'km' } },
      { type: 'repeat', label: 'Tyre rotation', emoji: '🛞', schedule: { mode: 'count', every: 10000, unit: 'km' } },
      { type: 'repeat', label: 'Insurance renewal', emoji: '📄', schedule: { mode: 'once', warn: 1, warnUnit: 'month' } },
      { type: 'text', label: 'Plate number' },
    ],
  },
  {
    key: 'meds', name: 'Medication', emoji: '💊', color: 'rose', itemWord: 'medicine',
    blurb: 'Daily doses and refills',
    blocks: [
      { type: 'text', label: 'Medicine', title: true },
      { type: 'text', label: 'Dose' },
      { type: 'repeat', label: 'Take', emoji: '💊', time: '08:00', schedule: { mode: 'fixed', freq: 'daily' } },
      { type: 'repeat', label: 'Refill', emoji: '🏥', schedule: { mode: 'after', every: 30, unit: 'day' } },
    ],
  },
  {
    key: 'bills', name: 'Bills & renewals', emoji: '🧾', color: 'butter', itemWord: 'bill',
    blurb: 'Monthly bills, subscriptions, passport, licence',
    blocks: [
      { type: 'text', label: 'Name', title: true },
      { type: 'number', label: 'Amount' },
      { type: 'repeat', label: 'Pay', emoji: '💳', schedule: { mode: 'fixed', freq: 'monthly', day: 1 } },
      { type: 'note', label: 'Note' },
    ],
  },
];

export const BLANK: Template = {
  key: 'blank', name: 'New list', emoji: '📋', color: 'mint', itemWord: 'item',
  blurb: 'Start with just a name and one repeat, then add blocks',
  blocks: [
    { type: 'text', label: 'Name', title: true },
    { type: 'repeat', label: '', emoji: '🔁', schedule: { mode: 'after', every: 1, unit: 'week' } },
  ],
};

export function listFromTemplate(t: Template, order: number): List {
  let titleBlockId = '';
  const blocks = t.blocks.map(({ title, ...spec }) => {
    const b = { ...structuredClone(spec), id: uid() } as Block;
    if (title && !titleBlockId) titleBlockId = b.id;
    return b;
  });
  return {
    id: uid(), name: t.name, emoji: t.emoji, color: t.color, blocks, titleBlockId, itemWord: t.itemWord, kind: t.key,
    createdAt: new Date().toISOString(), order,
  };
}

export function itemWordFor(list: List): string {
  return list.itemWord || 'item';
}

export const BLOCK_INFO: Record<Block['type'], { emoji: string; name: string; hint: string }> = {
  text: { emoji: '📝', name: 'Text', hint: 'A name, a dose, a plate number' },
  photo: { emoji: '📷', name: 'Photo', hint: 'A picture, shown on the card' },
  number: { emoji: '🔢', name: 'Number', hint: 'Pot size, amount, weight' },
  choice: { emoji: '📋', name: 'Choice', hint: 'Pick one: Low / Medium / Bright' },
  date: { emoji: '📅', name: 'Date', hint: 'Bought on, birthday' },
  note: { emoji: '🗒️', name: 'Note', hint: 'Longer text' },
  repeat: { emoji: '🔁', name: 'Repeat', hint: 'A task that comes back and reminds you' },
};

export const LIST_EMOJIS = ['🌱', '🪴', '🌵', '🐶', '🐱', '🐟', '🏠', '🧹', '🛏️', '🚗', '🚲', '💊', '🧾', '💳', '🛂', '📚', '🏋️', '🦷', '👶', '🎂', '🧺', '🍳', '💻', '📋'];
export const ITEM_EMOJIS = ['🌿', '🪴', '🌵', '🌱', '🌸', '🌻', '🐶', '🐱', '🐰', '🐟', '🐦', '🛏️', '🧽', '🧺', '🚗', '🛵', '💊', '💳', '🛂', '📄', '🦷', '👓', '🔋', '💧'];

/** Guesses which template an older list came from (lists made before 'kind' existed). */
export function guessKind(list: List): string {
  const base = list.name.replace(/s+d+$/, '');
  return TEMPLATES.find((t) => t.name === base)?.key ?? TEMPLATES.find((t) => t.emoji === list.emoji)?.key ?? 'blank';
}

type Suggestion = Omit<RepeatBlock, 'id'>;
const after = (label: string, emoji: string, every: number, unit: 'day' | 'week' | 'month' | 'year'): Suggestion => ({ type: 'repeat', label, emoji, schedule: { mode: 'after', every, unit } });
const daily = (label: string, emoji: string): Suggestion => ({ type: 'repeat', label, emoji, schedule: { mode: 'fixed', freq: 'daily' } });
const monthly = (label: string, emoji: string): Suggestion => ({ type: 'repeat', label, emoji, schedule: { mode: 'fixed', freq: 'monthly', day: 1 } });
const once = (label: string, emoji: string): Suggestion => ({ type: 'repeat', label, emoji, schedule: { mode: 'once', warn: 1, warnUnit: 'month' } });
const km = (label: string, emoji: string, every: number): Suggestion => ({ type: 'repeat', label, emoji, schedule: { mode: 'count', every, unit: 'km' } });

/** Tasks offered under "Add block", by kind of list. */
export const TASK_SUGGESTIONS: Record<string, Suggestion[]> = {
  plants: [after('Water', '💧', 7, 'day'), after('Fertilize', '🧪', 1, 'month'), after('Mist', '🌫️', 3, 'day'), after('Rotate pot', '🔄', 2, 'week'), after('Check for pests', '🐛', 2, 'week'), after('Prune', '✂️', 3, 'month'), after('Repot', '🪴', 1, 'year')],
  pets: [daily('Feed', '🍽️'), daily('Walk', '🦮'), monthly('Flea medicine', '💊'), after('Worming', '💊', 3, 'month'), after('Bath', '🛁', 1, 'month'), after('Nail trim', '💅', 1, 'month'), after('Grooming', '✂️', 6, 'week'), after('Clean bed or cage', '🧹', 1, 'week'), after('Vet check-up', '🩺', 1, 'year'), after('Vaccination', '💉', 1, 'year')],
  home: [after('Clean', '🧽', 1, 'week'), after('Vacuum', '🧹', 1, 'week'), after('Change bedsheets', '🛏️', 2, 'week'), after('Laundry', '🧺', 1, 'week'), after('Take out trash', '🗑️', 3, 'day'), after('Clean fridge', '🧊', 1, 'month'), after('Descale kettle', '☕', 1, 'month'), after('Replace filter', '🌀', 3, 'month')],
  car: [km('Oil change', '🛢️', 5000), km('Tyre rotation', '🛞', 10000), after('Check tyre pressure', '🛞', 1, 'month'), after('Car wash', '🚿', 2, 'week'), after('Service', '🔧', 1, 'year'), once('Insurance renewal', '📄'), once('Road tax', '🧾'), once('Inspection', '🔍')],
  meds: [daily('Take', '💊'), after('Refill', '🏥', 30, 'day'), after('Doctor visit', '🩺', 6, 'month'), once('Prescription renewal', '📄')],
  bills: [monthly('Pay', '💳'), once('Renew', '📄'), after('Review', '🔍', 1, 'year')],
  blank: [after('Clean', '🧽', 1, 'week'), after('Check', '👀', 1, 'month'), monthly('Pay', '💳'), once('Renew', '📄'), after('Replace', '🔄', 6, 'month'), after('Check-up', '🩺', 1, 'year')],
};
