// Brush positions a carwash can have, with how many of each can be registered.
export const BRUSH_CATEGORIES = [
  { key: 'dak', label: 'Dakborstel', max: 3 },
  { key: 'verticaal_links', label: 'Verticale borstel links', max: 5 },
  { key: 'verticaal_rechts', label: 'Verticale borstel rechts', max: 5 },
  { key: 'halfhoog_links', label: 'Half hoge verticale borstel links', max: 3 },
  { key: 'halfhoog_rechts', label: 'Half hoge verticale borstel rechts', max: 3 },
  { key: 'wiel_links', label: 'Wielborstel links', max: 3 },
  { key: 'wiel_rechts', label: 'Wielborstel rechts', max: 3 },
  { key: 'droog_horizontaal', label: 'Droogborstel horizontaal', max: 1 },
  { key: 'droog_verticaal_links', label: 'Droogborstel verticaal links', max: 1 },
  { key: 'droog_verticaal_rechts', label: 'Droogborstel verticaal rechts', max: 1 },
  { key: 'flappen', label: 'Set flappen', max: 1 },
] as const;

export type BrushCategory = (typeof BRUSH_CATEGORIES)[number]['key'];

export const BRUSH_CATEGORY_KEYS = BRUSH_CATEGORIES.map((c) => c.key) as BrushCategory[];

export function brushCategoryInfo(key: string) {
  return BRUSH_CATEGORIES.find((c) => c.key === key);
}

const typeOf = (key: string) => key.replace(/_(links|rechts)$/, '');

// Left and right of the same sort wear alike, so they share how long they last
export function sameBrushType(key: string): string[] {
  return BRUSH_CATEGORY_KEYS.filter((k) => typeOf(k) === typeOf(key));
}

// The day textile was mounted, as "YYYY-MM-DD" in Belgian time
export const textileDay = (at: Date | string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels' }).format(new Date(at));

// Reads such a day; undefined when it is not a real day, too long ago or still to come. Noon, so it is the same day everywhere.
export function parseTextileDay(value: unknown): Date | undefined {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return undefined;
  return value >= '2000-01-01' && value <= textileDay(new Date()) ? date : undefined;
}

// ── Order in the tunnel ──────────────────────────────────────
export interface TunnelBrush {
  id: string;
  category: string;
  label: string;
  place?: number | null; // chosen by the owner; null: not chosen yet
}

// What the car meets at one moment: a brush together with its counterpart on the other side
export interface TunnelStep<T extends TunnelBrush = TunnelBrush> {
  key: string;
  brushes: T[];
  fixed: boolean; // drying brushes and flaps always close the tunnel
}

const DEFAULT_ORDER = ['dak', 'verticaal', 'wiel', 'halfhoog'];

// The steps in driving order. Until the owner chooses an order it follows the numbers in the names.
// A brush added later goes right behind the previous one of its sort.
// Expects the brushes of each category in their own order.
export function tunnelSteps<T extends TunnelBrush>(brushes: T[]): TunnelStep<T>[] {
  interface Step extends TunnelStep<T> { type: string; number: number; place: number | null }
  const steps = new Map<string, Step>();
  const seen = new Map<string, number>();
  const taken = new Set<string>();
  for (const brush of brushes) {
    const type = typeOf(brush.category);
    const nth = (seen.get(brush.category) ?? 0) + 1;
    seen.set(brush.category, nth);
    let number = Number(brush.label.match(/\d+/)?.[0] ?? nth);
    while (taken.has(`${brush.category} ${number}`)) number += 1;
    taken.add(`${brush.category} ${number}`);
    const dry = type.startsWith('droog');
    const key = dry ? 'droog' : `${type} ${number}`;
    const step = steps.get(key) ?? { key, type, number, brushes: [], fixed: dry || type === 'flappen', place: null };
    step.brushes.push(brush);
    step.place ??= brush.place ?? null;
    steps.set(key, step);
  }
  const all = [...steps.values()];
  const rank = (s: Step) => (DEFAULT_ORDER.includes(s.type) ? DEFAULT_ORDER.indexOf(s.type) : DEFAULT_ORDER.length);
  const loose = all.filter((s) => !s.fixed && s.place == null).sort((a, b) => a.number - b.number || rank(a) - rank(b));
  const ordered = all.filter((s) => !s.fixed && s.place != null).sort((a, b) => a.place! - b.place!);
  const chosen = ordered.length > 0;
  for (const step of loose) {
    let at = ordered.length;
    if (chosen) {
      const before = ordered.findLastIndex((s) => s.type === step.type && s.number < step.number);
      const after = ordered.findIndex((s) => s.type === step.type);
      if (before >= 0) at = before + 1;
      else if (after >= 0) at = after;
    }
    ordered.splice(at, 0, step);
  }
  const last = all.filter((s) => s.fixed).sort((a, b) => Number(a.type === 'flappen') - Number(b.type === 'flappen'));
  return [...ordered, ...last].map(({ key, brushes: items, fixed }) => ({ key, brushes: items, fixed }));
}
