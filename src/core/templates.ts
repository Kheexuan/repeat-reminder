import type { Block, ColorKey, List } from './types';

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
    id: uid(), name: t.name, emoji: t.emoji, color: t.color, blocks, titleBlockId, itemWord: t.itemWord,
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
