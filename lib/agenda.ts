import type { Types } from 'mongoose';
import type { AgendaKind } from '@/lib/models';

// Agenda items on the Planning page: a free note, or an interior cleaning with the
// customer's details, or a planned visit by an external company.

export interface AgendaInput {
  date?: string;
  time?: string;
  text?: string;
  kind?: AgendaKind;
  customerName?: string;
  customerPhone?: string;
  carType?: string;
  treatment?: string;
  note?: string;
}

export interface AgendaEventItem {
  id: string;
  date: string;
  time: string;
  text: string;
  kind: AgendaKind;
  customerName: string;
  customerPhone: string;
  carType: string;
  treatment: string;
  note: string;
  createdByName: string;
  createdBy: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const clean = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// The document fields for an agenda item, or null when something required is missing:
// a date always, the text for a note, the customer and treatment for an interior cleaning,
// the company name for an external visit.
export function agendaFields(input: AgendaInput) {
  if (!input.date || !DAY.test(input.date)) return null;
  const base = { date: new Date(input.date), time: clean(input.time, 5), note: clean(input.note, 1000) };
  if (input.kind === 'interieur') {
    const customer_name = clean(input.customerName);
    const treatment = clean(input.treatment);
    const car_type = clean(input.carType);
    if (!customer_name || !treatment) return null;
    return {
      ...base,
      kind: 'interieur' as const,
      customer_name,
      customer_phone: clean(input.customerPhone, 40),
      car_type,
      treatment,
      text: [customer_name, car_type, treatment].filter(Boolean).join(' · '),
    };
  }
  if (input.kind === 'firma') {
    const customer_name = clean(input.customerName);
    const treatment = clean(input.treatment);
    if (!customer_name) return null;
    return {
      ...base,
      kind: 'firma' as const,
      customer_name,
      customer_phone: clean(input.customerPhone, 40),
      car_type: '',
      treatment,
      text: [customer_name, treatment].filter(Boolean).join(' · '),
    };
  }
  const text = clean(input.text, 1000);
  if (!text) return null;
  return { ...base, kind: 'algemeen' as const, text, customer_name: '', customer_phone: '', car_type: '', treatment: '' };
}

export function serializeAgendaEvent(d: Record<string, unknown>): AgendaEventItem {
  return {
    id: (d._id as Types.ObjectId).toString(),
    date: (d.date as Date).toISOString().slice(0, 10),
    time: (d.time as string) ?? '',
    text: (d.text as string) ?? '',
    kind: (d.kind as AgendaKind) ?? 'algemeen',
    customerName: (d.customer_name as string) ?? '',
    customerPhone: (d.customer_phone as string) ?? '',
    carType: (d.car_type as string) ?? '',
    treatment: (d.treatment as string) ?? '',
    note: (d.note as string) ?? '',
    createdByName: (d.created_by_name as string) ?? '',
    createdBy: (d.created_by as Types.ObjectId | undefined)?.toString() ?? '',
  };
}
