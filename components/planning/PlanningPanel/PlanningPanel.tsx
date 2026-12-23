'use client';

import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { ContractAlert } from '@/components/contract/ContractAlert/ContractAlert';
import { PlanningOverview } from '@/components/planning/PlanningOverview/PlanningOverview';
import { AgendaSheet } from '@/components/planning/AgendaSheet/AgendaSheet';
import { VerlofAanvraag } from '@/components/planning/VerlofAanvraag/VerlofAanvraag';
import { VerlofOverzicht } from '@/components/planning/VerlofOverzicht/VerlofOverzicht';
import { Afwezigheid } from '@/components/planning/Afwezigheid/Afwezigheid';
import { VerlofBeslissen } from '@/components/planning/VerlofBeslissen/VerlofBeslissen';
import type { AgendaEventItem } from '@/lib/agenda';
import type { AbsenceKind, AgendaKind } from '@/lib/models';
import { VakantieSaldo } from '@/components/planning/VakantieSaldo/VakantieSaldo';
import { VerlofUren, WHOLE_DAY, type LeaveTimes } from '@/components/planning/VerlofUren/VerlofUren';
import { DEFAULT_DAY_HOURS, leavesOverlap, type LeaveEntitlement } from '@/lib/leave-days';
import type { VerlofItem } from '@/lib/verlof';
import type { ContractStatus } from '@/lib/contract-hours';
import styles from './PlanningPanel.module.scss';

export interface Shift {
  id: string;
  userId: string;
  userName: string;
  date: string;
  startTime: string;
  endTime: string;
  note: string;
  colleagues?: { name: string; startTime: string; endTime: string }[]; // employee view only
}

export interface PlanningEmployee {
  id: string;
  name: string;
  siteIds?: string[];
}

export interface LeavePerson extends PlanningEmployee {
  leaveDays: LeaveEntitlement[];
  dayHours: number | null; // hours of one full leave day; null = the default
}

export interface AllowedSite {
  id: string;
  name: string;
}

interface PlanningPanelProps {
  siteId: string;
  userRole: string;
  currentUserId: string;
  shifts: Shift[];
  employees: PlanningEmployee[];
  leavePeople: LeavePerson[]; // employees and technicians, for leave
  myLeaveDays?: LeaveEntitlement[];
  myDayHours?: number | null;
  agendaEvents: AgendaEventItem[];
  verlofItems: VerlofItem[];
  weekStart: string;
  allowedSites?: AllowedSite[];
  contractStatus?: ContractStatus[];
  leaveShiftCounts?: Record<string, number>;
}

// Message-key suffixes for planning.dagKort.* / planning.dagLang.* (Mon..Sun)
const DAY_KEYS = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'] as const;

// All date-only strings are treated as UTC calendar dates throughout —
// parsing/formatting via local-time Date methods (getDay/setDate/
// toISOString round-trips) silently shifts the date by one day for any
// browser timezone ahead of UTC (e.g. Belgium in CEST), so every helper
// here uses the UTC variants instead.
function addDays(dateStr: string, n: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function getMondayOf(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() - (day - 1));
  return d.toISOString().slice(0, 10);
}

function fmtDayLabel(dateStr: string, locale: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  return d.toLocaleDateString(locale === 'fr' ? 'fr-BE' : 'nl-BE', {
    day: 'numeric', month: 'short', timeZone: 'UTC',
    // Leave can be planned far ahead: name the year when it isn't this one
    ...(d.getUTCFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
  });
}








export function PlanningPanel({ siteId, userRole, currentUserId, shifts: initialShifts, employees, leavePeople: initialLeavePeople, myLeaveDays = [], myDayHours = null, agendaEvents: initialAgendaEvents, verlofItems: initialVerlofItems, weekStart: initialWeekStart, allowedSites = [], contractStatus = [], leaveShiftCounts = {} }: PlanningPanelProps) {
  const t = useTranslations('planning');
  const tCommon = useTranslations('common');
  const tContract = useTranslations('contract');
  const locale = useLocale();
  const fmtDay = (dateStr: string) => fmtDayLabel(dateStr, locale);
  const [shifts, setShifts] = useState<Shift[]>(initialShifts);
  const [agendaEvents, setAgendaEvents] = useState<AgendaEventItem[]>(initialAgendaEvents);
  const [verlofItems, setVerlofItems] = useState<VerlofItem[]>(initialVerlofItems);
  const [leavePeople, setLeavePeople] = useState(initialLeavePeople);
  const [weekStart, setWeekStart] = useState(getMondayOf(initialWeekStart));
  const [shiftError, setShiftError] = useState('');

  // New verlof form (per day, opened inline like agenda-item)
  const [verlofFormDate, setVerlofFormDate] = useState<string | null>(null);
  const [verlofKind, setVerlofKind] = useState<AbsenceKind>('verlof');
  const [verlofUserId, setVerlofUserId] = useState('');
  const [verlofStart, setVerlofStart] = useState('');
  const [verlofEnd, setVerlofEnd] = useState('');
  const [verlofTimes, setVerlofTimes] = useState(WHOLE_DAY);
  const [savingVerlof, setSavingVerlof] = useState(false);

  // Agenda item being added (item null) or changed
  const [agendaSheet, setAgendaSheet] = useState<{ item: AgendaEventItem | null; date: string; kind?: AgendaKind } | null>(null);

  // New shift form
  const [newSiteId, setNewSiteId] = useState(siteId);
  // Any employee can be scheduled at any carwash — not just the sites they're
  // currently assigned to.
  const siteEmployees = employees;
  const [newUserId, setNewUserId] = useState(employees[0]?.id ?? '');
  const [newDate, setNewDate] = useState(initialWeekStart);
  const [newStart, setNewStart] = useState('08:00');
  const [newEnd, setNewEnd] = useState('17:00');
  const [newNote, setNewNote] = useState('');
  const [saving, setSaving] = useState(false);

  const isOwner = userRole === 'owner' || userRole === 'developer';
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels' }).format(new Date());

  // Deep-link from a push notification: /planning?item=<id> scrolls to and
  // highlights that specific shift (employee's "Mijn werkschema" view).
  const searchParams = useSearchParams();
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const shiftRowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  useEffect(() => {
    const itemId = searchParams.get('item');
    if (!itemId) return;
    setHighlightId(itemId);
    const timeout = setTimeout(() => {
      shiftRowRefs.current[itemId]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 50);
    const clear = setTimeout(() => setHighlightId(null), 4000);
    return () => { clearTimeout(timeout); clearTimeout(clear); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Build 7-day week
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  // Filter shifts to current week
  const weekShifts = shifts.filter((s) => weekDays.includes(s.date));
  const weekAgenda = agendaEvents.filter((a) => weekDays.includes(a.date));
  // Upcoming agenda notes, for the employee view (not tied to their own shifts)
  const upcomingAgenda = agendaEvents
    .filter((a) => a.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));

  const upcomingFirms = upcomingAgenda.filter((a) => a.kind === 'firma');

  // Leave, sickness and other absence. Only approved leave counts in the calendar; open requests wait for a decision
  const approvedLeave = verlofItems.filter((v) => v.status === 'goedgekeurd');
  const vacations = approvedLeave.filter((v) => v.kind === 'verlof');
  const leaveRequests = verlofItems.filter((v) => v.status === 'aangevraagd');
  function verlofOn(date: string): VerlofItem[] {
    return approvedLeave.filter((v) => v.startDate <= date && v.endDate >= date);
  }
  // Leave during the shift being entered
  function absenceOf(userId: string, date: string): VerlofItem | undefined {
    return approvedLeave.find((v) => v.userId === userId && leavesOverlap(v, { startDate: date, endDate: date, startTime: newStart, endTime: newEnd }));
  }

  const isOnVerlof = (userId: string, date: string) => !!absenceOf(userId, date);
  // E.g. "Ziek: Jan · tot en met 5 jan"
  const absenceLabel = (v: VerlofItem) => [
    `${t(`afwezigSoort.${v.kind}`)}: ${v.userName}`,
    v.startTime ? `${v.startTime}–${v.endTime}` : v.endDate !== v.startDate || v.kind === 'ziek' ? t('nogTot', { date: fmtDay(v.endDate) }) : '',
  ].filter(Boolean).join(' · ');

  // My shifts (for employee view)
  const myShifts = shifts
    .filter((s) => s.userId === currentUserId)
    .sort((a, b) => a.date.localeCompare(b.date));

  async function handleAddShift(e: React.FormEvent) {
    e.preventDefault();
    if (!newUserId || !newDate) return;
    setShiftError('');
    const emp = employees.find((em) => em.id === newUserId);
    if (isOnVerlof(newUserId, newDate)) {
      setShiftError(t('heeftVerlof', { name: emp?.name ?? t('dezeMedewerker'), date: newDate }));
      return;
    }
    setSaving(true);
    const res = await fetch('/api/planning', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        siteId: newSiteId,
        userId: newUserId,
        userName: emp?.name ?? '',
        date: newDate,
        startTime: newStart,
        endTime: newEnd,
        note: newNote,
      }),
    });
    if (res.ok) {
      const shift = (await res.json()) as Shift;
      // Only show it in this week view if it belongs to the carwash
      // currently being viewed — the form can add a shift for a different
      // site without switching the page away from it.
      if (newSiteId === siteId) {
        setShifts((prev) => [...prev, shift]);
      }
      setNewNote('');
    } else {
      const err = (await res.json().catch(() => null)) as { error?: string } | null;
      setShiftError(err?.error ?? t('opslaanMislukt'));
    }
    setSaving(false);
  }

  // The server also clears the shifts planned in that period, at every carwash
  async function addVerlof(userId: string, startDate: string, endDate: string, times: LeaveTimes, kind: AbsenceKind = 'verlof', note = ''): Promise<boolean> {
    const res = await fetch('/api/verlof', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, startDate, endDate, ...times, kind, note }),
    }).catch(() => null);
    if (!res?.ok) return false;
    const item = (await res.json()) as VerlofItem;
    setVerlofItems((prev) => [...prev, item]);
    clearShiftsDuring(item);
    return true;
  }

  async function handleAddVerlof() {
    if (!verlofUserId || !verlofStart || !verlofEnd) return;
    setSavingVerlof(true);
    if (await addVerlof(verlofUserId, verlofStart, verlofEnd, verlofStart === verlofEnd ? verlofTimes : WHOLE_DAY, verlofKind)) {
      setVerlofFormDate(null);
      setVerlofUserId('');
      setVerlofStart('');
      setVerlofEnd('');
      setVerlofTimes(WHOLE_DAY);
    }
    setSavingVerlof(false);
  }

  async function handleDeleteVerlof(id: string): Promise<boolean> {
    const res = await fetch(`/api/verlof/${id}`, { method: 'DELETE' }).catch(() => null);
    if (!res?.ok) return false;
    setVerlofItems((prev) => prev.filter((v) => v.id !== id));
    return true;
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/planning/${id}`, { method: 'DELETE' });
    if (res.ok) setShifts((prev) => prev.filter((s) => s.id !== id));
  }

  // A longer or shorter doctor's certificate; the server clears the shifts in the added days
  async function saveEndDate(id: string, endDate: string): Promise<boolean> {
    const res = await fetch(`/api/verlof/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endDate }),
    }).catch(() => null);
    if (!res?.ok) return false;
    const item = (await res.json()) as VerlofItem;
    setVerlofItems((prev) => prev.map((v) => (v.id === id ? item : v)));
    clearShiftsDuring(item);
    return true;
  }

  // How many leave days one leave counts for (null = count automatically)
  async function saveDays(id: string, days: number | null): Promise<boolean> {
    const res = await fetch(`/api/verlof/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ days }),
    }).catch(() => null);
    if (!res?.ok) return false;
    const item = (await res.json()) as VerlofItem;
    setVerlofItems((prev) => prev.map((v) => (v.id === id ? item : v)));
    return true;
  }

  async function saveLeaveTotal(userId: string, year: number, days: number | null): Promise<boolean> {
    const res = await fetch(`/api/users/${userId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ leaveDays: { year, days } }),
    }).catch(() => null);
    if (!res?.ok) return false;
    setLeavePeople((prev) => prev.map((p) => (p.id === userId
      ? { ...p, leaveDays: [...p.leaveDays.filter((e) => e.year !== year), ...(days === null ? [] : [{ year, days }])] }
      : p)));
    return true;
  }

  async function saveDayHours(userId: string, hours: number | null): Promise<boolean> {
    const res = await fetch(`/api/users/${userId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ leaveDayHours: hours }),
    }).catch(() => null);
    if (!res?.ok) return false;
    setLeavePeople((prev) => prev.map((p) => (p.id === userId ? { ...p, dayHours: hours } : p)));
    return true;
  }

  function clearShiftsDuring(v: VerlofItem) {
    if (v.startTime) {
      // Only those hours are taken out of the shifts: read that day again
      fetch(`/api/planning?siteId=${siteId}&from=${v.startDate}&to=${v.startDate}`, { cache: 'no-store' })
        .then((r) => (r.ok ? (r.json() as Promise<Shift[]>) : null))
        .then((day) => { if (day) setShifts((prev) => [...prev.filter((s) => s.date !== v.startDate), ...day]); })
        .catch(() => {});
      return;
    }
    setShifts((prev) => prev.filter((s) => !(s.userId === v.userId && s.date >= v.startDate && s.date <= v.endDate)));
  }

  function handleLeaveDecided(item: VerlofItem) {
    setVerlofItems((prev) => prev.map((v) => (v.id === item.id ? item : v)));
    // Approving also clears the shifts planned in that period (server side)
    if (item.status === 'goedgekeurd') clearShiftsDuring(item);
  }

  const sheet = agendaSheet && (
    <AgendaSheet
      siteId={siteId}
      item={agendaSheet.item}
      date={agendaSheet.date}
      kind={agendaSheet.kind}
      onClose={() => setAgendaSheet(null)}
      onSaved={(saved) => {
        setAgendaEvents((prev) => [...prev.filter((a) => a.id !== saved.id), saved]
          .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)));
        setAgendaSheet(null);
      }}
      onDeleted={(id) => {
        setAgendaEvents((prev) => prev.filter((a) => a.id !== id));
        setAgendaSheet(null);
      }}
    />
  );

  // One agenda item with everything on it; whoever may change it gets an edit button
  const agendaCard = (a: AgendaEventItem, showDate: boolean) => (
    <div key={a.id} className={styles.agendaChip}>
      <div className={styles.agendaHead}>
        <span className={styles.agendaTime}>
          {[showDate ? fmtDay(a.date) : '', a.time, a.kind === 'algemeen' ? '' : t(`soort.${a.kind}`)].filter(Boolean).join(' · ')}
        </span>
        {(isOwner || a.createdBy === currentUserId) && (
          <button type="button" className={styles.agendaEdit} onClick={() => setAgendaSheet({ item: a, date: a.date })}>
            {tCommon('bewerken')}
          </button>
        )}
      </div>
      {a.kind !== 'algemeen' ? (
        <>
          <span className={styles.agendaText}>
            <strong>{a.customerName}</strong>
            {a.customerPhone && <> · <a href={`tel:${a.customerPhone.replace(/[^\d+]/g, '')}`}>{a.customerPhone}</a></>}
          </span>
          {(a.carType || a.treatment) && <span className={styles.agendaText}>{[a.carType, a.treatment].filter(Boolean).join(' · ')}</span>}
        </>
      ) : (
        <span className={styles.agendaText}>{a.text}</span>
      )}
      {a.note && <span className={styles.chipNote}>{a.note}</span>}
    </div>
  );

  function prevWeek() { setWeekStart((w) => addDays(w, -7)); }
  function nextWeek() { setWeekStart((w) => addDays(w, 7)); }

  if (!isOwner) {
    // ── Employee view: my upcoming shifts ───────────────────
    return (
      <div className={styles.wrapper}>
        <div className={styles.myShiftsCard}>
          <h2 className={styles.cardTitle}>{t('agenda')}</h2>
          {upcomingAgenda.length > 0 && (
            <div className={styles.agendaList}>{upcomingAgenda.map((a) => agendaCard(a, true))}</div>
          )}
          <button type="button" className={styles.navBtn} onClick={() => setAgendaSheet({ item: null, date: today })}>
            {t('agendaItemToevoegen')}
          </button>
        </div>
        <div className={styles.myShiftsCard}>
          <h2 className={styles.cardTitle}>{t('mijnWerkschema')}</h2>
          {myShifts.length === 0 ? (
            <p className={styles.empty}>{t('geenShiftenKomend')}</p>
          ) : (
            <div className={styles.myList}>
              {myShifts.map((s) => {
                const isPast = s.date < today;
                const isToday = s.date === today;
                return (
                  <div
                    key={s.id}
                    ref={(el) => { shiftRowRefs.current[s.id] = el; }}
                    className={[styles.myShift, isPast ? styles.past : '', isToday ? styles.isToday : '', highlightId === s.id ? styles.shiftHighlight : ''].filter(Boolean).join(' ')}
                  >
                    <div className={styles.myShiftDate}>
                      <span className={styles.myShiftDay}>{t(`dagLang.${DAY_KEYS[(new Date(`${s.date}T00:00:00Z`).getUTCDay() + 6) % 7]}`)}</span>
                      <span className={styles.myShiftDateStr}>{fmtDay(s.date)}</span>
                      {isToday && <span className={styles.todayBadge}>{tCommon('vandaag')}</span>}
                    </div>
                    <div className={styles.myShiftTime}>
                      <span>{s.startTime} – {s.endTime}</span>
                      {s.note && <span className={styles.shiftNote}>{s.note}</span>}
                      {!isPast && (
                        <span className={styles.colleagues}>
                          {s.colleagues?.length
                            ? t('samenMet', { names: s.colleagues.map((c) => `${c.name} (${c.startTime}–${c.endTime})`).join(', ') })
                            : t('alleenIngepland')}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <VerlofAanvraag userId={currentUserId} today={today} items={verlofItems} entitlements={myLeaveDays} dayHours={myDayHours ?? DEFAULT_DAY_HOURS} fmtDay={fmtDay} />
        {sheet}
      </div>
    );
  }

  // ── Owner view: week calendar ───────────────────────────────
  const contractOf = (userId: string) => contractStatus.find((c) => c.userId === userId);

  return (
    <div className={styles.wrapper}>
      {isOwner && <ContractAlert items={contractStatus} />}
      <VerlofBeslissen requests={leaveRequests} approved={vacations} shiftCounts={leaveShiftCounts} people={leavePeople} today={today} fmtDay={fmtDay} onSaveDays={saveDays} onDecided={handleLeaveDecided} />

      {/* ── Externe firma's: wie komt wanneer ── */}
      <div className={styles.myShiftsCard}>
        <h2 className={styles.cardTitle}>{t('externeFirmas')}</h2>
        {upcomingFirms.length > 0
          ? <div className={styles.agendaList}>{upcomingFirms.map((a) => agendaCard(a, true))}</div>
          : <p className={styles.empty}>{t('geenFirmas')}</p>}
        <button type="button" className={styles.navBtn} onClick={() => setAgendaSheet({ item: null, date: today, kind: 'firma' })}>
          {t('firmaInplannen')}
        </button>
      </div>

      {/* Week navigation */}
      <div className={styles.weekNav}>
        <button className={styles.navBtn} onClick={prevWeek}>{t('vorigeWeek')}</button>
        <span className={styles.weekLabel}>
          {fmtDay(weekStart)} — {fmtDay(addDays(weekStart, 6))}
        </span>
        <button className={styles.navBtn} onClick={nextWeek}>{t('volgendeWeek')}</button>
      </div>

      {/* Week day list (single column — agenda style) */}
      <div className={styles.dayList}>
        {weekDays.map((date, i) => {
          const dayShifts = weekShifts.filter((s) => s.date === date);
          const dayAgenda = weekAgenda.filter((a) => a.date === date);
          const dayVerlof = verlofOn(date);
          const isToday = date === today;
          return (
            <div key={date} className={[styles.dayRow, isToday ? styles.todayCol : ''].join(' ')}>
              <div className={styles.dayHeader}>
                <span className={styles.dayName}>{t(`dagKort.${DAY_KEYS[i]}`)}</span>
                <span className={styles.dayDate}>{fmtDay(date)}</span>
                {isToday && <span className={styles.todayBadge}>{tCommon('vandaag')}</span>}
              </div>

              {dayVerlof.length > 0 && (
                <div className={styles.verlofBand}>
                  {dayVerlof.map((v) => (
                    <span key={v.id} className={styles.verlofChip}>
                      {absenceLabel(v)}
                      <button
                        type="button"
                        className={styles.verlofDelete}
                        onClick={() => { if (window.confirm(t(v.kind === 'verlof' ? 'verlofVerwijderVraag' : 'afwezigheidVerwijderVraag', { name: v.userName }))) handleDeleteVerlof(v.id); }}
                        aria-label={tCommon('verwijderen')}
                      >✕</button>
                    </span>
                  ))}
                </div>
              )}

              {verlofFormDate === date ? (
                <div className={styles.agendaAddRow}>
                  <select className={styles.agendaTextInput} aria-label={t('reden')} value={verlofKind} onChange={(e) => setVerlofKind(e.target.value as AbsenceKind)}>
                    <option value="verlof">{t('afwezigSoort.verlof')}</option>
                    <option value="ziek">{t('afwezigSoort.ziek')}</option>
                    <option value="afwezig">{t('andereReden')}</option>
                  </select>
                  <select
                    className={styles.agendaTextInput}
                    value={verlofUserId}
                    onChange={(e) => setVerlofUserId(e.target.value)}
                  >
                    <option value="">{t('medewerkerKiezen')}</option>
                    {leavePeople.map((em) => (
                      <option key={em.id} value={em.id}>{em.name}</option>
                    ))}
                  </select>
                  <input
                    type="date"
                    className={styles.agendaTimeInput}
                    value={verlofStart}
                    onChange={(e) => setVerlofStart(e.target.value)}
                  />
                  <input
                    type="date"
                    className={styles.agendaTimeInput}
                    value={verlofEnd}
                    onChange={(e) => setVerlofEnd(e.target.value)}
                  />
                  {verlofStart === verlofEnd && <VerlofUren value={verlofTimes} onChange={setVerlofTimes} />}
                  <button
                    type="button"
                    className={styles.agendaAddBtn}
                    onClick={handleAddVerlof}
                    disabled={savingVerlof || !verlofUserId || !verlofStart || !verlofEnd || (!!verlofTimes.startTime && verlofTimes.endTime <= verlofTimes.startTime)}
                  >
                    {savingVerlof ? '...' : 'OK'}
                  </button>
                  <button
                    type="button"
                    className={styles.chipDelete}
                    onClick={() => { setVerlofFormDate(null); setVerlofUserId(''); setVerlofStart(''); setVerlofEnd(''); setVerlofTimes(WHOLE_DAY); }}
                    aria-label={tCommon('annuleren')}
                  >✕</button>
                </div>
              ) : (
                <button
                  type="button"
                  className={styles.navBtn}
                  onClick={() => { setVerlofFormDate(date); setVerlofKind('verlof'); setVerlofStart(date); setVerlofEnd(date); }}
                >
                  {t('plusVerlof')}
                </button>
              )}

              {dayAgenda.length > 0 && (
                <div className={styles.agendaList}>{dayAgenda.map((a) => agendaCard(a, false))}</div>
              )}
              <button type="button" className={styles.navBtn} onClick={() => setAgendaSheet({ item: null, date })}>
                {t('plusAgendaItem')}
              </button>

              <div className={styles.dayShifts}>
                {dayShifts.length === 0 && (
                  <span className={styles.emptyDay}>{t('geenShiftenGepland')}</span>
                )}
                {dayShifts.map((s) => (
                  <div key={s.id} className={styles.shiftChip}>
                    <div className={styles.chipName}>{s.userName}</div>
                    <div className={styles.chipTime}>{s.startTime}–{s.endTime}</div>
                    {s.note && <div className={styles.chipNote}>{s.note}</div>}
                    <button
                      className={styles.chipDelete}
                      onClick={() => handleDelete(s.id)}
                      aria-label={t('shiftVerwijderen')}
                    >✕</button>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <Afwezigheid absences={approvedLeave.filter((v) => v.kind !== 'verlof')} people={leavePeople} today={today} fmtDay={fmtDay} onAdd={addVerlof} onEndDate={saveEndDate} onDelete={handleDeleteVerlof} />
      <VerlofOverzicht approved={vacations} people={leavePeople} today={today} fmtDay={fmtDay} onAdd={addVerlof} onDelete={handleDeleteVerlof} onSaveDays={saveDays} />
      {leavePeople.length > 0 && <VakantieSaldo people={leavePeople} leaves={verlofItems} today={today} onSaveTotal={saveLeaveTotal} onSaveDayHours={saveDayHours} />}

      {/* ── Uren per medewerker: gepland vs gewerkt, alle carwashes ── */}
      {employees.length > 0 && <PlanningOverview weekStart={weekStart} />}

      {/* Add shift form */}
      <form className={styles.addForm} onSubmit={handleAddShift} noValidate>
        <h3 className={styles.formTitle}>{t('shiftToevoegen')}</h3>
        <div className={styles.formFields}>
          {allowedSites.length > 1 && (
            <div className={styles.formField}>
              <label className={styles.label}>{t('carwash')}</label>
              <select
                className={styles.select}
                value={newSiteId}
                onChange={(e) => setNewSiteId(e.target.value)}
              >
                {allowedSites.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          )}
          <div className={styles.formField}>
            <label className={styles.label}>{t('medewerker')}</label>
            <select
              className={styles.select}
              value={newUserId}
              onChange={(e) => { setNewUserId(e.target.value); setShiftError(''); }}
            >
              {siteEmployees.map((em) => (
                <option key={em.id} value={em.id} disabled={isOnVerlof(em.id, newDate)}>
                  {em.name}{isOnVerlof(em.id, newDate) ? ` (${t(`afwezigSoort.${absenceOf(em.id, newDate)!.kind}`).toLowerCase()})` : ''}
                  {contractOf(em.id)?.reached ? ` (${tContract('bereikt')})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.formField}>
            <label className={styles.label}>{t('datum')}</label>
            <input
              type="date"
              className={styles.input}
              value={newDate}
              onChange={(e) => { setNewDate(e.target.value); setShiftError(''); }}
            />
          </div>
          <div className={styles.formField}>
            <label className={styles.label}>{t('van')}</label>
            <input
              type="time"
              className={styles.input}
              value={newStart}
              onChange={(e) => setNewStart(e.target.value)}
            />
          </div>
          <div className={styles.formField}>
            <label className={styles.label}>{t('tot')}</label>
            <input
              type="time"
              className={styles.input}
              value={newEnd}
              onChange={(e) => setNewEnd(e.target.value)}
            />
          </div>
          <div className={[styles.formField, styles.noteField].join(' ')}>
            <label className={styles.label}>{t('opmerking')}</label>
            <input
              type="text"
              className={styles.input}
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder={t('optioneel')}
            />
          </div>
        </div>
        {verlofOn(newDate).length > 0 && (
          <div className={styles.verlofBand}>
            <span className={styles.label}>{t('wieIsAfwezig', { date: fmtDay(newDate) })}</span>
            {verlofOn(newDate).map((v) => <span key={v.id} className={styles.verlofChip}>{absenceLabel(v)}</span>)}
          </div>
        )}
        {shiftError && <p className={styles.shiftError}>{shiftError}</p>}
        <button
          type="submit"
          className={styles.submitBtn}
          disabled={saving || !newUserId || !newDate || isOnVerlof(newUserId, newDate)}
        >
          {saving ? t('opslaanBezig') : t('shiftToevoegen')}
        </button>
      </form>
      {sheet}
    </div>
  );
}
