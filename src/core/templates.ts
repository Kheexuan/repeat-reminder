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
    blurb: 'Watering, feeding, misting — as often as each plant needs',
    blocks: [
      { type: 'text', label: 'Name', title: true },
      { type: 'photo', label: 'Photo' },
      { type: 'repeat', label: 'Water', emoji: '💧', schedule: { mode: 'after', every: 1, unit: 'week' } },
      { type: 'repeat', label: 'Fertilize', emoji: '🧪', schedule: { mode: 'after', every: 1, unit: 'month' } },
      { type: 'choice', label: 'Sunlight', options: ['Low', 'Medium', 'Bright'] },
    ],
  },
  {
    key: 'pets', name: 'Pets', emoji: '🐶', color: 'peach', itemWord: 'pet',
    blurb: 'Flea medicine, vaccines, vet visits — and what they cost',
    blocks: [
      { type: 'text', label: 'Name', title: true },
      { type: 'photo', label: 'Photo' },
      { type: 'repeat', label: 'Flea medicine', emoji: '💊', schedule: { mode: 'fixed', freq: 'monthly', day: 1 } },
      { type: 'repeat', label: 'Vet check-up', emoji: '🩺', schedule: { mode: 'after', every: 1, unit: 'year' } },
      { type: 'repeat', label: 'Vaccination', emoji: '💉', schedule: { mode: 'after', every: 1, unit: 'year' } },
      { type: 'date', label: 'Birthday' },
    ],
  },
  {
    key: 'home', name: 'Home chores', emoji: '🏠', color: 'lavender', itemWord: 'room',
    blurb: 'Each room and its chores — sweep, vacuum, change the sheets',
    blocks: [
      { type: 'text', label: 'Room', title: true },
      { type: 'repeat', label: 'Clean', emoji: '🧽', schedule: { mode: 'after', every: 1, unit: 'week' } },
    ],
  },
  {
    key: 'car', name: 'Car', emoji: '🚗', color: 'sky', itemWord: 'vehicle',
    blurb: 'Servicing and renewals',
    blocks: [
      { type: 'text', label: 'Vehicle', title: true },
      { type: 'repeat', label: 'Oil change', emoji: '🛢️', schedule: { mode: 'count', every: 10000, unit: 'km' } },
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
    blurb: 'Monthly bills and renewals, with a total for the month',
    blocks: [
      { type: 'text', label: 'Name', title: true },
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
  plants: [after('Water', '💧', 1, 'week'), after('Fertilize', '🧪', 1, 'month'), after('Mist', '🌫️', 3, 'day'), after('Rotate pot', '🔄', 2, 'week'), after('Wipe leaves', '🧽', 2, 'week'), after('Check for pests', '🐛', 2, 'week'), after('Prune', '✂️', 3, 'month'), after('Repot', '🪴', 18, 'month')],
  pets: [daily('Feed', '🍽️'), daily('Fresh water', '💧'), daily('Walk', '🦮'), after('Brush teeth', '🦷', 1, 'week'), after('Clean bed or cage', '🧹', 1, 'week'), monthly('Flea medicine', '💊'), after('Worming', '💊', 3, 'month'), after('Bath', '🛁', 1, 'month'), after('Nail trim', '💅', 1, 'month'), after('Grooming', '✂️', 6, 'week'), after('Vet check-up', '🩺', 1, 'year'), after('Vaccination', '💉', 1, 'year')],
  home: [after('Clean', '🧽', 1, 'week'), after('Sweep', '🧹', 3, 'day'), after('Vacuum', '🌀', 1, 'week'), after('Mop floors', '🪣', 1, 'week'), after('Dust', '🪶', 2, 'week'), after('Wipe counters', '🧽', 2, 'day'), after('Wash dishes', '🍽️', 1, 'day'), after('Clean fridge', '🧊', 1, 'month'), after('Descale kettle', '☕', 1, 'month'), after('Scrub toilet', '🚽', 1, 'week'), after('Clean shower', '🚿', 1, 'week'), after('Change toothbrush', '🪥', 3, 'month'), after('Change bedsheets', '🛏️', 2, 'week'), after('Laundry', '🧺', 1, 'week'), after('Clean lint filter', '🧺', 1, 'month'), after('Water garden', '🌻', 2, 'day'), after('Mow lawn', '🌿', 2, 'week'), after('Take out trash', '🗑️', 3, 'day'), after('Clean windows', '🪟', 1, 'month'), after('Replace aircon filter', '❄️', 3, 'month'), after('Test smoke alarm', '🔔', 1, 'month')],
  car: [km('Oil change', '🛢️', 10000), km('Tyre rotation', '🛞', 10000), km('Air filter', '🌀', 20000), km('Brake check', '🛑', 20000), after('Check tyre pressure', '🛞', 1, 'month'), after('Car wash', '🚿', 2, 'week'), after('Battery check', '🔋', 6, 'month'), after('Wiper blades', '🌧️', 1, 'year'), after('Service', '🔧', 1, 'year'), once('Insurance renewal', '📄'), once('Road tax', '🧾'), once('Inspection', '🔍'), once('Licence renewal', '🪪')],
  meds: [daily('Take', '💊'), after('Refill', '🏥', 30, 'day'), after('Check stock', '📦', 2, 'week'), after('Doctor visit', '🩺', 6, 'month'), after('Blood test', '🩸', 6, 'month'), once('Prescription renewal', '📄'), once('Expiry date', '⏳')],
  bills: [monthly('Pay', '💳'), once('Renew', '📄'), once('Free trial ends', '⏰'), once('Price goes up', '📈'), after('Review', '🔍', 1, 'year')],
  oneoff: [once('Remind me', '⏰')],
  blank: [after('Clean', '🧽', 1, 'week'), after('Check', '👀', 1, 'month'), monthly('Pay', '💳'), once('Renew', '📄'), after('Replace', '🔄', 6, 'month'), after('Check-up', '🩺', 1, 'year')],
};

/** Rooms offered when adding one to Home chores. */
export const ROOMS = ['Kitchen', 'Bathroom', 'Bedroom', 'Living room', 'Laundry', 'Outside', 'Whole home'];
const ROOM_CHORES: Record<string, string[]> = {
  kitchen: ['Wipe counters', 'Wash dishes', 'Mop floors', 'Clean fridge', 'Descale kettle', 'Take out trash', 'Sweep'],
  bathroom: ['Scrub toilet', 'Clean shower', 'Mop floors', 'Change toothbrush', 'Clean windows'],
  bedroom: ['Change bedsheets', 'Vacuum', 'Dust', 'Sweep'],
  'living room': ['Vacuum', 'Dust', 'Sweep', 'Mop floors', 'Clean windows'],
  laundry: ['Laundry', 'Clean lint filter', 'Sweep'],
  outside: ['Water garden', 'Mow lawn', 'Sweep', 'Clean windows'],
  'whole home': ['Take out trash', 'Vacuum', 'Replace aircon filter', 'Test smoke alarm', 'Clean windows'],
};
/** Chore ideas for a room: the ones that fit it first, then the rest. */
export function choresFor(room: string): Suggestion[] {
  const first = ROOM_CHORES[room.trim().toLowerCase()] ?? [];
  const all = TASK_SUGGESTIONS.home;
  const rank = (label: string) => (first.includes(label) ? first.indexOf(label) : first.length + 1);
  return [...all].sort((a, b) => rank(a.label) - rank(b.label));
}

type InfoBlock = Exclude<Block, RepeatBlock>;
export interface InfoSuggestion {
  emoji: string;
  hint?: string;
  block: DistOmit<InfoBlock, 'id'>;
}
const text = (label: string, emoji: string, hint?: string): InfoSuggestion => ({ emoji, hint, block: { type: 'text', label } });
const num = (label: string, emoji: string, unit?: string): InfoSuggestion => ({ emoji, block: { type: 'number', label, unit } });
const pick = (label: string, emoji: string, options: string[]): InfoSuggestion => ({ emoji, hint: options.join(' · '), block: { type: 'choice', label, options } });
const date = (label: string, emoji: string): InfoSuggestion => ({ emoji, block: { type: 'date', label } });
const note = (label: string, emoji: string, hint?: string): InfoSuggestion => ({ emoji, hint, block: { type: 'note', label } });
const photo: InfoSuggestion = { emoji: '📷', hint: 'Shown on the card', block: { type: 'photo', label: 'Photo' } };

/** Ready-made info blocks offered under "Add block", by kind of list. */
export const INFO_SUGGESTIONS: Record<string, InfoSuggestion[]> = {
  plants: [photo, text('Kind of plant', '🌿', 'e.g. Monstera deliciosa'), pick('Sunlight', '☀️', ['Low', 'Medium', 'Bright']), pick('Spot', '📍', ['Living room', 'Bedroom', 'Kitchen', 'Balcony', 'Office', 'Outside']), num('Pot size', '📏', 'cm'), pick('Soil', '🪨', ['Normal', 'Cactus', 'Orchid', 'Chunky']), date('Bought on', '📅'), note('Care notes', '🗒️', 'Likes, dislikes, what worked')],
  pets: [photo, text('Breed', '🐾'), date('Birthday', '🎂'), num('Weight', '⚖️', 'kg'), text('Microchip number', '🔖'), text('Vet', '🩺', 'Clinic name and phone'), text('Food', '🍽️', 'Brand and amount'), note('Allergies & health', '⚠️')],
  home: [photo, pick('Who does it', '🙋', ['Me', 'Partner', 'Kids', 'Everyone']), num('Minutes it takes', '⏱️', 'min'), note('Supplies needed', '🧴')],
  car: [photo, text('Plate number', '🔢'), text('Model', '🚗', 'e.g. Mazda 3, 2019'), text('Insurance company', '🛡️'), text('Policy number', '📄'), text('Tyre size', '🛞', 'e.g. 205/55 R16'), pick('Fuel', '⛽', ['Petrol', 'Diesel', 'Hybrid', 'Electric']), text('Workshop', '🔧', 'Name and phone')],
  meds: [text('Dose', '💊', 'e.g. 1 tablet, 500 mg'), pick('Take it', '🍽️', ['Before food', 'With food', 'After food', 'Any time']), num('Pills left', '📦'), text('Prescribed by', '🩺'), text('Pharmacy', '🏥'), date('Expires on', '⏳'), note('Side effects & notes', '🗒️')],
  bills: [pick('Pay with', '💳', ['Card', 'Bank transfer', 'Auto-debit', 'Cash']), text('Account or reference', '🔖'), text('Website or app', '🌐'), date('Started on', '📅'), note('Note', '🗒️')],
  blank: [photo, text('Text', '📝'), num('Number', '🔢'), date('Date', '📅'), note('Note', '🗒️')],
};
