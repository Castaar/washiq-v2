'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import styles from './AccountForm.module.scss';
import { IconEye, IconEyeOff } from '@/components/ui/icons';
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher/LanguageSwitcher';
import { NotificationSettings } from '@/components/account/NotificationSettings/NotificationSettings';

interface UserItem {
  id: string;
  name: string;
  firstName?: string;
  lastName?: string;
  email: string;
  role: string;
  siteIds: string[];
  contractHours: number | null;
}

export interface EnergyBillItem {
  id: string;
  year: number;
  month: number;
  amount_euro: number;
}

export interface MaintenanceTaskItem {
  id: string;
  description: string;
  trigger_type: 'washes' | 'weeks' | 'months' | 'fixed_date' | 'fixed_months';
  trigger_value: number;
  trigger_day: number;
  trigger_month: number;
  trigger_month_list: number[];
  last_done_at: string | null;
  washes_at_last_done: number;
}

export interface AccountFormProps {
  users: UserItem[];
  siteId: string;
  currentUser: { id: string; name: string; firstName?: string; lastName?: string; email: string; birthday?: string } | null;
  role: 'developer' | 'owner' | 'employee' | 'technician';
  maintenanceTasks: MaintenanceTaskItem[];
  currentTotalWashes: number;
  energyBills: EnergyBillItem[];
  allowedSites?: { id: string; name: string }[];
}

// ── Main component ────────────────────────────────────────────
export function AccountForm({ users: initialUsers, siteId, currentUser, role, maintenanceTasks: initialTasks, currentTotalWashes, energyBills: initialBills, allowedSites = [] }: AccountFormProps) {
  const router = useRouter();
  const t = useTranslations('account');
  const tLogin = useTranslations('login');
  const tCommon = useTranslations('common');
  const tTaal = useTranslations('taal');
  const locale = useLocale();
  const numLocale = locale === 'fr' ? 'fr-BE' : 'nl-BE';
  const isEmployee = role === 'employee' || role === 'technician';
  const canAddSite = role === 'owner' || role === 'developer';

  // ── Nieuwe carwash toevoegen ───────────────────────────────
  const [newSiteName, setNewSiteName] = useState('');
  const [newSiteLocation, setNewSiteLocation] = useState('');
  const [addingSite, setAddingSite] = useState(false);
  const [addSiteError, setAddSiteError] = useState('');
  const [addSiteSuccess, setAddSiteSuccess] = useState('');
  const [sitesList, setSitesList] = useState(allowedSites);
  const [deletingSiteId, setDeletingSiteId] = useState<string | null>(null);

  async function handleDeleteSite(id: string, name: string) {
    if (id === siteId) return;
    if (!window.confirm(t('confirmDeleteSite', { name }))) return;
    setDeletingSiteId(id);
    try {
      const res = await fetch(`/api/sites/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setSitesList((prev) => prev.filter((s) => s.id !== id));
      }
    } finally {
      setDeletingSiteId(null);
    }
  }

  async function handleAddSite(e: React.MouseEvent) {
    e.preventDefault();
    setAddSiteError('');
    setAddSiteSuccess('');
    if (!newSiteName.trim() || !newSiteLocation.trim()) {
      setAddSiteError(t('vulNaamLocatie'));
      return;
    }
    setAddingSite(true);
    try {
      const res = await fetch('/api/sites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newSiteName.trim(), location: newSiteLocation.trim() }),
      });
      const data = await res.json() as { id?: string; name?: string; error?: string };
      if (res.ok && data.id) {
        setSitesList((prev) => [...prev, { id: data.id!, name: data.name ?? newSiteName.trim() }]);
        setNewSiteName('');
        setNewSiteLocation('');
        setAddSiteSuccess(t('toegevoegd', { name: newSiteName.trim() }));
        router.refresh();
      } else {
        setAddSiteError(data.error ?? t('foutStatus', { status: res.status }));
      }
    } catch {
      setAddSiteError(t('netwerkfout'));
    } finally {
      setAddingSite(false);
    }
  }

  // ── Copy config state ─────────────────────────────────────
  const canCopy = (role === 'owner' || role === 'developer') && allowedSites.length >= 2;
  const [copySourceId, setCopySourceId] = useState(allowedSites[0]?.id ?? '');
  const [copyTargetId, setCopyTargetId] = useState(allowedSites[1]?.id ?? '');
  const [copyPrograms, setCopyPrograms] = useState(true);
  const [copyProducts, setCopyProducts] = useState(true);
  const [copyMaintenance, setCopyMaintenance] = useState(true);
  const [copyPrices, setCopyPrices] = useState(false);
  const [copying, setCopying] = useState(false);
  const [copyResult, setCopyResult] = useState<string | null>(null);

  async function handleCopyConfig() {
    if (!copySourceId || !copyTargetId || copySourceId === copyTargetId) return;
    setCopying(true);
    setCopyResult(null);
    try {
      const res = await fetch(`/api/sites/${copySourceId}/copy-config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetSiteId: copyTargetId, copyPrograms, copyProducts, copyMaintenance, copyPrices }),
      });
      const data = await res.json() as { ok?: boolean; results?: { programs: number; products: number; maintenance: number; prices: number }; error?: string };
      if (res.ok && data.results) {
        const r = data.results;
        const parts = [];
        if (r.programs) parts.push(t('aantalProgrammas', { count: String(r.programs) }));
        if (r.products) parts.push(t('aantalProducten', { count: String(r.products) }));
        if (r.maintenance) parts.push(t('aantalOnderhoudstaken', { count: String(r.maintenance) }));
        if (r.prices) parts.push(t('prijsconfiguratie').toLowerCase());
        setCopyResult(parts.length ? `${t('gekopieerd')}: ${parts.join(', ')}.` : t('nietsTeKopieren'));
      } else {
        setCopyResult(data.error ?? t('foutBijKopieren'));
      }
    } catch {
      setCopyResult(t('netwerkfout'));
    } finally {
      setCopying(false);
    }
  }

  // Accountgegevens
  const [email, setEmail] = useState(currentUser?.email ?? '');
  const [password, setPassword] = useState('');
  const [birthday, setBirthday] = useState(currentUser?.birthday ?? '');
  const [myFirst, setMyFirst] = useState(currentUser?.firstName ?? '');
  const [myLast, setMyLast] = useState(currentUser?.lastName ?? '');
  const [myNameSaved, setMyNameSaved] = useState(false);
  const myNameComplete = myFirst.trim() !== '' && myLast.trim() !== '';
  async function saveMyName() {
    if (!myNameComplete) return;
    if (myFirst.trim() === (currentUser?.firstName ?? '') && myLast.trim() === (currentUser?.lastName ?? '')) return;
    const res = await fetch('/api/account', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ firstName: myFirst.trim(), lastName: myLast.trim() }),
    });
    if (res.ok) { setMyNameSaved(true); setTimeout(() => setMyNameSaved(false), 2500); }
  }

  // Name of a colleague (owner/developer): edited inline
  const [editNameId, setEditNameId] = useState<string | null>(null);
  const [editFirst, setEditFirst] = useState('');
  const [editLast, setEditLast] = useState('');
  const [editNameError, setEditNameError] = useState('');
  async function saveUserName(userId: string) {
    if (!editFirst.trim() || !editLast.trim()) { setEditNameError(t('voorEnAchternaamNodig')); return; }
    const res = await fetch(`/api/users/${userId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ firstName: editFirst.trim(), lastName: editLast.trim() }),
    });
    if (res.ok) {
      setUsers((prev) => prev.map((u) => (u.id === userId
        ? { ...u, firstName: editFirst.trim(), lastName: editLast.trim(), name: `${editFirst.trim()} ${editLast.trim()}` }
        : u)));
      setEditNameId(null);
      setEditNameError('');
    } else {
      setEditNameError(t('opslaanMislukt'));
    }
  }

  // Personeelsgegevens
  const [users, setUsers] = useState(initialUsers);
  const [contractSavedId, setContractSavedId] = useState<string | null>(null);
  const [newFirst, setNewFirst] = useState('');
  const [newLast, setNewLast] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'employee' | 'technician' | 'owner'>('employee');
  // Carwashes the new user gets access to; null = not touched yet, so all of them
  const [newSiteIds, setNewSiteIds] = useState<string[] | null>(null);
  const chosenSiteIds = newSiteIds ?? sitesList.map((s) => s.id);
  const [siteSaveError, setSiteSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [addingUser, setAddingUser] = useState(false);
  const [addUserError, setAddUserError] = useState('');
  const [addUserSuccess, setAddUserSuccess] = useState('');
  const [resetOpenId, setResetOpenId] = useState<string | null>(null);
  const [newPasswordValue, setNewPasswordValue] = useState('');
  const [resettingUserId, setResettingUserId] = useState<string | null>(null);
  const [resetDoneId, setResetDoneId] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showNewUserPassword, setShowNewUserPassword] = useState(false);

  // Energiefacturen
  const MAANDEN_SHORT = locale === 'fr'
    ? Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString('fr-BE', { month: 'short' }))
    : ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  const [bills, setBills] = useState<EnergyBillItem[]>(initialBills);
  const [billYear, setBillYear] = useState(String(new Date().getFullYear()));
  const [billMonth, setBillMonth] = useState(String(new Date().getMonth() + 1));
  const [billAmount, setBillAmount] = useState('');
  const [savingBill, setSavingBill] = useState(false);
  const [editingBill, setEditingBill] = useState<string | null>(null);
  const [editBillAmount, setEditBillAmount] = useState('');

  async function handleSaveBill() {
    if (!billAmount) return;
    setSavingBill(true);
    try {
      const res = await fetch('/api/energy-bills', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ siteId, year: Number(billYear), month: Number(billMonth), amount_euro: parseFloat(billAmount) }),
      });
      if (res.ok) {
        const data = (await res.json()) as EnergyBillItem;
        setBills((prev) => {
          const filtered = prev.filter((b) => !(b.year === data.year && b.month === data.month));
          return [data, ...filtered].sort((a, b) => b.year - a.year || b.month - a.month);
        });
        setBillAmount('');
      }
    } finally {
      setSavingBill(false);
    }
  }

  async function handleUpdateBill(id: string) {
    const res = await fetch(`/api/energy-bills/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount_euro: parseFloat(editBillAmount) }),
    });
    if (res.ok) {
      const data = (await res.json()) as EnergyBillItem;
      setBills((prev) => prev.map((b) => (b.id === id ? data : b)));
      setEditingBill(null);
    }
  }

  async function handleDeleteBill(id: string) {
    await fetch(`/api/energy-bills/${id}`, { method: 'DELETE' });
    setBills((prev) => prev.filter((b) => b.id !== id));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await fetch('/api/account', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentUserId: currentUser?.id,
          email: email || undefined,
          newPassword: password || undefined,
          birthday: birthday || undefined,
          ...(myNameComplete ? { firstName: myFirst.trim(), lastName: myLast.trim() } : {}),
        }),
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleRevokeUser(userId: string, userName: string) {
    if (!window.confirm(t('bevestigOpzeggen', { name: userName }))) return;
    await fetch(`/api/users/${userId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ removeSiteId: siteId }),
    });
    setUsers((prev) => prev.filter((u) => u.id !== userId));
  }

  async function handleSaveNewPassword(userId: string) {
    if (!newPasswordValue.trim() || newPasswordValue.length < 6) return;
    setResettingUserId(userId);
    setResetDoneId(null);
    try {
      const res = await fetch(`/api/users/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword: newPasswordValue }),
      });
      if (res.ok) {
        setResetOpenId(null);
        setNewPasswordValue('');
        setResetDoneId(userId);
        setTimeout(() => setResetDoneId((id) => (id === userId ? null : id)), 4000);
      }
    } finally {
      setResettingUserId(null);
    }
  }

  // Which carwashes an employee or technician can see; at least one stays on
  async function handleToggleSite(u: UserItem, toggledId: string) {
    const visible = sitesList.map((s) => s.id);
    const current = u.siteIds.filter((id) => visible.includes(id));
    const next = current.includes(toggledId) ? current.filter((id) => id !== toggledId) : [...current, toggledId];
    if (next.length === 0) return;
    setSiteSaveError(null);
    const res = await fetch(`/api/users/${u.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next.length > current.length ? { addSiteId: toggledId } : { removeSiteId: toggledId }),
    }).catch(() => null);
    if (res?.ok) setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, siteIds: next } : x)));
    else setSiteSaveError(u.id);
  }

  // Monthly contract hours — saved when the field loses focus; empty clears it
  async function handleSaveContract(userId: string, value: string) {
    const hours = value.trim() === '' ? null : Number(value.replace(',', '.'));
    if (hours !== null && (!Number.isFinite(hours) || hours < 0)) return;
    const current = users.find((u) => u.id === userId)?.contractHours ?? null;
    if ((hours || null) === current) return;
    const res = await fetch(`/api/users/${userId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contractHours: hours }),
    });
    if (res.ok) {
      setUsers((prev) => prev.map((u) => u.id === userId ? { ...u, contractHours: hours || null } : u));
      setContractSavedId(userId);
      setTimeout(() => setContractSavedId((id) => (id === userId ? null : id)), 2500);
    }
  }

  async function handleChangeRole(userId: string, newUserRole: string) {
    const res = await fetch(`/api/users/${userId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: newUserRole }),
    });
    if (res.ok) {
      setUsers((prev) => prev.map((u) => u.id === userId ? { ...u, role: newUserRole } : u));
    }
  }

  async function handleAddUser(e: React.MouseEvent) {
    e.preventDefault();
    setAddUserError('');
    setAddUserSuccess('');
    if (!newFirst.trim() || !newLast.trim() || !newEmail.trim() || !newPassword) {
      setAddUserError(t('vulAlleVelden'));
      return;
    }
    if (chosenSiteIds.length === 0) {
      setAddUserError(t('kiesCarwash'));
      return;
    }
    setAddingUser(true);
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ siteIds: chosenSiteIds, firstName: newFirst.trim(), lastName: newLast.trim(), email: newEmail.trim(), password: newPassword, role: newRole }),
      });
      const data = await res.json() as { id?: string; error?: string };
      if (res.ok && data.id) {
        const fullNewName = `${newFirst.trim()} ${newLast.trim()}`;
        // The list shows who works on the active carwash
        if (chosenSiteIds.includes(siteId)) {
          setUsers((prev) => [...prev, { id: data.id!, name: fullNewName, firstName: newFirst.trim(), lastName: newLast.trim(), email: newEmail.trim(), role: newRole, siteIds: chosenSiteIds, contractHours: null }]);
        }
        setNewSiteIds(null);
        setNewFirst('');
        setNewLast('');
        setNewEmail('');
        setNewPassword('');
        setNewRole('employee');
        setAddUserSuccess(t('toegevoegd', { name: fullNewName }));
        setTimeout(() => setAddUserSuccess(''), 4000);
      } else {
        setAddUserError(data.error ?? t('foutStatus', { status: res.status }));
      }
    } catch {
      setAddUserError(t('netwerkfout'));
    } finally {
      setAddingUser(false);
    }
  }

  // ── Maintenance task state ─────────────────────────────────
  const [tasks, setTasks] = useState<MaintenanceTaskItem[]>(initialTasks);
  // markOpen: taskId → { date: string, washes: string }
  const [markOpen, setMarkOpen] = useState<Record<string, { date: string; washes: string }>>({});
  const [savingMark, setSavingMark] = useState<string | null>(null);

  const MAANDEN = locale === 'fr'
    ? Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString('fr-BE', { month: 'long' }))
    : ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];

  function taskTriggerLabel(task: MaintenanceTaskItem): string {
    if (task.trigger_type === 'washes') return t('elkeWassingen', { count: (task.trigger_value ?? 0).toLocaleString(numLocale) });
    if (task.trigger_type === 'weeks') return t('elkeWeken', { count: task.trigger_value });
    if (task.trigger_type === 'months') {
      if (task.trigger_value === 12) return t('eenKeerPerJaar');
      if (task.trigger_value === 24) return t('omDe2Jaar');
      return t('elkeMaanden', { count: task.trigger_value });
    }
    if (task.trigger_type === 'fixed_date') return t('jaarlijks', { date: `${task.trigger_day} ${MAANDEN[(task.trigger_month ?? 1) - 1]}` });
    if (task.trigger_type === 'fixed_months') return (task.trigger_month_list ?? []).map((m) => MAANDEN[m - 1]).join(' + ');
    return '';
  }

  function computeNextDue(task: MaintenanceTaskItem): { label: string; overdue: boolean } {
    const now = new Date();
    if (task.trigger_type === 'washes') {
      const next = (task.washes_at_last_done ?? 0) + task.trigger_value;
      const overdue = currentTotalWashes >= next;
      return {
        label: t('bijWgn', { next: next.toLocaleString(numLocale), current: currentTotalWashes.toLocaleString(numLocale) }),
        overdue,
      };
    }
    if (task.trigger_type === 'months' || task.trigger_type === 'weeks') {
      if (!task.last_done_at) return { label: t('nogNietGedaan'), overdue: true };
      const next = new Date(task.last_done_at);
      if (task.trigger_type === 'weeks') next.setDate(next.getDate() + 7 * task.trigger_value);
      else next.setMonth(next.getMonth() + task.trigger_value);
      const overdue = now >= next;
      return { label: next.toLocaleDateString(numLocale, { day: '2-digit', month: '2-digit', year: 'numeric' }), overdue };
    }
    if (task.trigger_type === 'fixed_date') {
      const d = task.trigger_day ?? 1;
      const m = (task.trigger_month ?? 1) - 1;
      let next = new Date(now.getFullYear(), m, d);
      if (next <= now) next = new Date(now.getFullYear() + 1, m, d);
      return { label: next.toLocaleDateString(numLocale, { day: '2-digit', month: 'long', year: 'numeric' }), overdue: false };
    }
    if (task.trigger_type === 'fixed_months') {
      const months = task.trigger_month_list ?? [];
      if (months.length === 0) return { label: '—', overdue: false };
      let next: Date | null = null;
      for (const m of months) {
        let candidate = new Date(now.getFullYear(), m - 1, 1);
        if (candidate <= now) candidate = new Date(now.getFullYear() + 1, m - 1, 1);
        if (!next || candidate < next) next = candidate;
      }
      return { label: next!.toLocaleDateString(numLocale, { month: 'long', year: 'numeric' }), overdue: false };
    }
    return { label: '—', overdue: false };
  }

  function toggleMark(id: string) {
    setMarkOpen((prev) =>
      id in prev
        ? Object.fromEntries(Object.entries(prev).filter(([k]) => k !== id))
        : { ...prev, [id]: { date: new Date().toISOString().slice(0, 10), washes: String(currentTotalWashes) } },
    );
  }

  async function handleMarkDone(taskId: string) {
    const fields = markOpen[taskId];
    if (!fields?.date) return;
    setSavingMark(taskId);
    try {
      const task = tasks.find((t) => t.id === taskId);
      const body: Record<string, unknown> = { last_done_at: fields.date };
      if (task?.trigger_type === 'washes') body.washes_at_last_done = currentTotalWashes;
      await fetch(`/api/maintenance/${taskId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? { ...t, last_done_at: new Date(fields.date).toISOString(), washes_at_last_done: task?.trigger_type === 'washes' ? currentTotalWashes : t.washes_at_last_done }
            : t,
        ),
      );
      setMarkOpen((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== taskId)));
    } finally {
      setSavingMark(null);
    }
  }

  if (isEmployee) {
    return (
      <div className={styles.card}>
        <section className={styles.section}>
          <h2 className={styles.sectionLabel}>{t('accountgegevens')}</h2>
          <div className={styles.row}>
            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>{t('voornaam')}</label>
              <input className={styles.input} type="text" autoComplete="given-name" value={myFirst} onChange={(e) => setMyFirst(e.target.value)} onBlur={saveMyName} />
            </div>
            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>{t('achternaam')}{myNameSaved && ` · ${t('opgeslagen')}`}</label>
              <input className={styles.input} type="text" autoComplete="family-name" value={myLast} onChange={(e) => setMyLast(e.target.value)} onBlur={saveMyName} />
              {!myLast.trim() && <span className={styles.userEmail}>{t('vulAchternaamIn')}</span>}
            </div>
            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>{t('verjaardag')}</label>
              <input
                className={styles.input}
                type="date"
                value={birthday}
                onChange={(e) => setBirthday(e.target.value)}
                onBlur={() =>
                  fetch('/api/account', {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ currentUserId: currentUser?.id, birthday }),
                  })
                }
              />
            </div>
            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>{tTaal('label')}</label>
              <LanguageSwitcher />
            </div>
            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>{t('meldingenLabel')}</label>
              <NotificationSettings />
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <form className={styles.card} onSubmit={handleSave} noValidate>

      {/* ── Accountgegevens ─────────────────────────────────── */}
      <section className={styles.section}>
        <h2 className={styles.sectionLabel}>{t('accountgegevens')}</h2>
        <div className={styles.row}>
          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>{t('voornaam')}</label>
            <input className={styles.input} type="text" autoComplete="given-name" value={myFirst} onChange={(e) => setMyFirst(e.target.value)} onBlur={saveMyName} />
          </div>
          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>{t('achternaam')}{myNameSaved && ` · ${t('opgeslagen')}`}</label>
            <input className={styles.input} type="text" autoComplete="family-name" value={myLast} onChange={(e) => setMyLast(e.target.value)} onBlur={saveMyName} />
            {!myLast.trim() && <span className={styles.userEmail}>{t('vulAchternaamIn')}</span>}
          </div>
          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>{tLogin('gebruikersnaam')}</label>
            <input
              className={styles.input}
              type="text"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>{t('password')}</label>
            <div className={styles.passwordWrap}>
              <input
                className={styles.input}
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••"
              />
              <button
                type="button"
                className={styles.eyeBtn}
                onClick={() => setShowPassword((v) => !v)}
                tabIndex={-1}
                aria-label={showPassword ? tLogin('wachtwoordVerbergen') : tLogin('wachtwoordTonen')}
              >
                {showPassword ? <IconEyeOff size={15} /> : <IconEye size={15} />}
              </button>
            </div>
          </div>
          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>{t('verjaardag')}</label>
            <input
              className={styles.input}
              type="date"
              value={birthday}
              onChange={(e) => setBirthday(e.target.value)}
            />
          </div>
          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>{tTaal('label')}</label>
            <LanguageSwitcher />
          </div>
          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel}>{t('meldingenLabel')}</label>
            <NotificationSettings />
          </div>
        </div>
      </section>

      {/* ── Carwash toevoegen ────────────────────────────────── */}
      {canAddSite && (
        <section className={styles.section}>
          <h2 className={styles.sectionLabel}>{t('carwashToevoegen')}</h2>
          <div className={styles.addUserRow}>
            <input
              className={styles.input}
              type="text"
              placeholder={t('naamPlaceholder')}
              value={newSiteName}
              onChange={(e) => setNewSiteName(e.target.value)}
            />
            <input
              className={styles.input}
              type="text"
              placeholder={t('locatiePlaceholder')}
              value={newSiteLocation}
              onChange={(e) => setNewSiteLocation(e.target.value)}
            />
          </div>
          <button
            type="button"
            className={styles.addUserBtn}
            onClick={handleAddSite}
            disabled={addingSite}
          >
            {addingSite ? tCommon('bezig') : tCommon('opslaan')}
          </button>
          {addSiteError && <p className={styles.addUserError}>{addSiteError}</p>}
          {addSiteSuccess && <p className={styles.addUserSuccess}>{addSiteSuccess}</p>}

          <div className={styles.stockList} style={{ marginTop: 12 }}>
            {sitesList.map((s) => (
              <div key={s.id} className={styles.stockRow}>
                <span className={styles.stockName}>{s.name}</span>
                <div className={styles.stockActions}>
                  {s.id === siteId ? (
                    <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{t('actiefKanNietVerwijderen')}</span>
                  ) : (
                    <button
                      type="button"
                      className={styles.deleteStockBtn}
                      onClick={() => handleDeleteSite(s.id, s.name)}
                      disabled={deletingSiteId === s.id}
                    >
                      {deletingSiteId === s.id ? '...' : '✕'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── Energiefacturen ─────────────────────────────────── */}
      <section className={styles.section}>
        <h2 className={styles.sectionLabel}>{t('energiefacturen')}</h2>

        {/* Add / upsert row */}
        <div className={styles.addUserRow} style={{ alignItems: 'flex-end', gap: 8, marginBottom: 12 }}>
          <div className={styles.fieldGroup} style={{ flex: '0 0 100px' }}>
            <label className={styles.fieldLabel}>{t('jaar')}</label>
            <input
              className={styles.input}
              type="number"
              min="2020"
              max="2099"
              value={billYear}
              onChange={(e) => setBillYear(e.target.value)}
            />
          </div>
          <div className={styles.fieldGroup} style={{ flex: '0 0 130px' }}>
            <label className={styles.fieldLabel}>{t('maand')}</label>
            <select className={styles.input} value={billMonth} onChange={(e) => setBillMonth(e.target.value)}>
              {MAANDEN_SHORT.map((m, i) => (
                <option key={i + 1} value={i + 1}>{m}</option>
              ))}
            </select>
          </div>
          <div className={styles.fieldGroup} style={{ flex: 1 }}>
            <label className={styles.fieldLabel}>{t('bedrag')}</label>
            <div className={styles.priceInputWrap}>
              <span className={styles.euroSign} aria-hidden="true">€</span>
              <input
                className={styles.priceInput}
                type="number"
                step="0.01"
                min="0"
                placeholder="0,00"
                value={billAmount}
                onChange={(e) => setBillAmount(e.target.value)}
              />
            </div>
          </div>
          <button
            type="button"
            className={styles.addUserBtn}
            onClick={handleSaveBill}
            disabled={savingBill || !billAmount}
            style={{ flexShrink: 0 }}
          >
            {savingBill ? tCommon('bezig') : tCommon('opslaan')}
          </button>
        </div>

        {/* Bill list */}
        <div className={styles.stockList}>
          {bills.length === 0 && (
            <p style={{ opacity: 0.5, fontSize: 13 }}>{t('nogGeenFacturen')}</p>
          )}
          {bills.map((b) => (
            <div key={b.id} className={styles.stockRow}>
              <span className={styles.stockName}>{MAANDEN_SHORT[b.month - 1]} {b.year}</span>
              {editingBill === b.id ? (
                <div className={styles.deliveryInline}>
                  <span className={styles.euroSign} aria-hidden="true">€</span>
                  <input
                    className={styles.deliveryInput}
                    type="number"
                    step="0.01"
                    min="0"
                    value={editBillAmount}
                    onChange={(e) => setEditBillAmount(e.target.value)}
                    autoFocus
                    style={{ width: 100 }}
                  />
                  <button type="button" className={styles.confirmDeliveryBtn} onClick={() => handleUpdateBill(b.id)}>OK</button>
                  <button type="button" className={styles.deleteStockBtn} onClick={() => setEditingBill(null)}>✕</button>
                </div>
              ) : (
                <>
                  <span className={styles.stockMeta}>€ {b.amount_euro.toFixed(2)}</span>
                  <div className={styles.stockActions}>
                    <button
                      type="button"
                      className={styles.addDeliveryBtn}
                      onClick={() => { setEditingBill(b.id); setEditBillAmount(String(b.amount_euro)); }}
                    >
                      {t('wijzigen')}
                    </button>
                    <button type="button" className={styles.deleteStockBtn} onClick={() => handleDeleteBill(b.id)}>✕</button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* ── Personeelsgegevens ──────────────────────────────── */}
      <section className={styles.section}>
        <h2 className={styles.sectionLabel}>{t('personeelsgegevens')}</h2>
        <div className={styles.userList}>
          {users.map((u) => {
            const canRevoke =
              u.id !== currentUser?.id &&
              (role === 'developer' || u.role === 'employee' || u.role === 'technician');
            const canChangeRole =
              u.id !== currentUser?.id &&
              (role === 'developer' || ((role === 'owner') && (u.role === 'employee' || u.role === 'technician')));
            const roleLabel = u.role === 'owner' ? t('roleFullOptions')
              : u.role === 'technician' ? t('roleTechnieker')
              : u.role === 'developer' ? t('roleDeveloper')
              : t('roleMedewerker');
            return (
              <div key={u.id} className={styles.userRow}>
                <span className={styles.userNameGroup}>
                  {editNameId === u.id ? (
                    <span className={styles.nameEdit}>
                      <input className={styles.input} placeholder={t('voornaam')} value={editFirst} onChange={(e) => setEditFirst(e.target.value)} />
                      <input className={styles.input} placeholder={t('achternaam')} value={editLast} onChange={(e) => setEditLast(e.target.value)} />
                      <span className={styles.nameEditActions}>
                        <button type="button" className={styles.revokeBtn} onClick={() => saveUserName(u.id)}>{t('opslaan')}</button>
                        <button type="button" className={styles.revokeBtn} onClick={() => { setEditNameId(null); setEditNameError(''); }}>{tCommon('annuleren')}</button>
                      </span>
                      {editNameError && <span className={styles.addUserError}>{editNameError}</span>}
                    </span>
                  ) : (
                    <>
                      <span className={styles.userName}>
                        {u.name}
                        {(canChangeRole || u.id === currentUser?.id || role === 'developer') && u.id !== currentUser?.id && (
                          <button
                            type="button"
                            className={styles.nameEditBtn}
                            onClick={() => { setEditNameId(u.id); setEditFirst(u.firstName ?? ''); setEditLast(u.lastName ?? ''); setEditNameError(''); }}
                            aria-label={t('naamWijzigen')}
                            title={t('naamWijzigen')}
                          >✎</button>
                        )}
                      </span>
                      {!u.lastName && <span className={styles.nameMissing}>{t('achternaamOntbreekt')}</span>}
                    </>
                  )}
                  {u.email && <span className={styles.userEmail}>{u.email}</span>}
                </span>
                {canChangeRole ? (
                  <select
                    className={`${styles.roleSelect} ${styles[`role_${u.role}`]}`}
                    value={u.role}
                    onChange={(e) => handleChangeRole(u.id, e.target.value)}
                  >
                    <option value="employee">{t('roleMedewerker')}</option>
                    <option value="technician">{t('roleTechnieker')}</option>
                    {role === 'developer' && <option value="owner">{t('roleFullOptions')}</option>}
                    {role === 'developer' && <option value="developer">{t('roleDeveloper')}</option>}
                  </select>
                ) : (
                  <span className={`${styles.roleBadge} ${styles[`role_${u.role}`]}`}>{roleLabel}</span>
                )}
                {canChangeRole && (u.role === 'employee' || u.role === 'technician') && (
                  <label className={styles.contractField} title={t('contractUitleg')}>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step={0.5}
                      className={`${styles.input} ${styles.contractInput}`}
                      defaultValue={u.contractHours ?? ''}
                      placeholder="–"
                      aria-label={t('contractUrenPerMaand', { name: u.name })}
                      onBlur={(e) => handleSaveContract(u.id, e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                    />
                    <span className={styles.contractUnit}>
                      {contractSavedId === u.id ? t('opgeslagen') : t('contractEenheid')}
                    </span>
                  </label>
                )}
                {canChangeRole && (
                  resetOpenId === u.id ? (
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      <input
                        type="text"
                        className={styles.input}
                        placeholder={t('minTekens')}
                        value={newPasswordValue}
                        onChange={(e) => setNewPasswordValue(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter' && newPasswordValue.length >= 6) handleSaveNewPassword(u.id); }}
                        autoFocus
                        style={{ width: 140 }}
                      />
                      <button
                        type="button"
                        className={styles.revokeBtn}
                        onClick={() => handleSaveNewPassword(u.id)}
                        disabled={resettingUserId === u.id || newPasswordValue.length < 6}
                      >
                        {resettingUserId === u.id ? '...' : tCommon('opslaan')}
                      </button>
                      <button
                        type="button"
                        className={styles.revokeBtn}
                        onClick={() => { setResetOpenId(null); setNewPasswordValue(''); }}
                      >
                        ✕
                      </button>
                      {newPasswordValue.length > 0 && newPasswordValue.length < 6 && (
                        <span className={styles.addUserError} style={{ width: '100%' }}>
                          {t('tekensNodig', { count: 6 - newPasswordValue.length })}
                        </span>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      className={styles.revokeBtn}
                      onClick={() => setResetOpenId(u.id)}
                    >
                      {resetDoneId === u.id ? t('opgeslagen') : t('wachtwoordResetten')}
                    </button>
                  )
                )}
                {canRevoke && (
                  <button
                    type="button"
                    className={styles.revokeBtn}
                    onClick={() => handleRevokeUser(u.id, u.name)}
                  >
                    {t('toegangOpzeggen')}
                  </button>
                )}
                {canChangeRole && sitesList.length > 1 && (u.role === 'employee' || u.role === 'technician') && (
                  <div className={styles.siteAccess}>
                    <span className={styles.siteAccessLabel}>{t('toegangTot')}</span>
                    {sitesList.map((s) => {
                      const on = u.siteIds.includes(s.id);
                      const last = on && sitesList.filter((x) => u.siteIds.includes(x.id)).length === 1;
                      return (
                        <label key={s.id} className={styles.siteCheck}>
                          <input type="checkbox" checked={on} disabled={last} onChange={() => handleToggleSite(u, s.id)} />
                          {s.name}
                        </label>
                      );
                    })}
                    {siteSaveError === u.id && <span className={styles.addUserError}>{t('opslaanMislukt')}</span>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className={styles.addUserBlock}>
          <span className={styles.addUserLabel}>{t('nieuweGebruikerToevoegen')}</span>
          <div className={styles.addUserRow}>
            <input
              className={styles.input}
              type="text"
              placeholder={t('voornaam')}
              autoComplete="off"
              value={newFirst}
              onChange={(e) => setNewFirst(e.target.value)}
            />
            <input
              className={styles.input}
              type="text"
              placeholder={t('achternaam')}
              autoComplete="off"
              value={newLast}
              onChange={(e) => setNewLast(e.target.value)}
            />
            <input
              className={styles.input}
              type="email"
              placeholder="john.dhoe@domain.com"
              autoComplete="off"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
            />
            <div className={styles.passwordWrap}>
              <input
                className={styles.input}
                type={showNewUserPassword ? 'text' : 'password'}
                placeholder="••••••••••"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <button
                type="button"
                className={styles.eyeBtn}
                onClick={() => setShowNewUserPassword((v) => !v)}
                tabIndex={-1}
                aria-label={showNewUserPassword ? tLogin('wachtwoordVerbergen') : tLogin('wachtwoordTonen')}
              >
                {showNewUserPassword ? <IconEyeOff size={15} /> : <IconEye size={15} />}
              </button>
            </div>
            <select
              className={styles.input}
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as 'employee' | 'technician' | 'owner')}
            >
              <option value="employee">{t('roleMedewerker')}</option>
              <option value="technician">{t('roleTechnieker')}</option>
              {(role === 'owner' || role === 'developer') && <option value="owner">{t('roleFullOptions')}</option>}
            </select>
          </div>
          <div className={styles.siteAccess}>
            <span className={styles.siteAccessLabel}>{t('toegangTot')}</span>
            {sitesList.map((s) => (
              <label key={s.id} className={styles.siteCheck}>
                <input
                  type="checkbox"
                  checked={chosenSiteIds.includes(s.id)}
                  onChange={() => setNewSiteIds(chosenSiteIds.includes(s.id) ? chosenSiteIds.filter((id) => id !== s.id) : [...chosenSiteIds, s.id])}
                />
                {s.name}
              </label>
            ))}
          </div>
          <button
            type="button"
            className={styles.addUserBtn}
            onClick={handleAddUser}
            disabled={addingUser}
          >
            {addingUser ? tCommon('bezig') : tCommon('opslaan')}
          </button>
          {addUserError && <p className={styles.addUserError}>{addUserError}</p>}
          {addUserSuccess && <p className={styles.addUserSuccess}>{addUserSuccess}</p>}
        </div>
      </section>

      {/* ── Onderhoud installatie ────────────────────────── */}
      {tasks.length > 0 && (
        <section className={styles.section}>
          <h2 className={styles.sectionLabel}>{t('onderhoudInstallatie')}</h2>
          <div className={styles.maintenanceList}>
            {tasks.map((mt) => {
              const { label: nextLabel, overdue } = computeNextDue(mt);
              const isMarkOpen = mt.id in markOpen;
              const lastDate = mt.last_done_at
                ? new Date(mt.last_done_at).toLocaleDateString(numLocale, { day: '2-digit', month: '2-digit', year: 'numeric' })
                : null;
              return (
                <div key={mt.id} className={[styles.maintenanceRow, overdue ? styles.maintenanceOverdue : ''].filter(Boolean).join(' ')}>
                  <div className={styles.maintenanceInfo}>
                    <span className={styles.maintenanceDesc}>{mt.description}</span>
                    <span className={styles.maintenanceTrigger}>{taskTriggerLabel(mt)}</span>
                  </div>
                  <div className={styles.maintenanceMeta}>
                    <span className={[styles.maintenanceStatus, overdue ? styles.statusOverdue : styles.statusOk].join(' ')}>
                      {overdue ? t('teLaat') : t('inOrde')}
                    </span>
                    <span className={styles.maintenanceNext}>{t('volgende', { label: nextLabel })}</span>
                    {lastDate && <span className={styles.maintenanceLast}>{t('laatste', { label: lastDate })}</span>}
                  </div>
                  <div className={styles.maintenanceActions}>
                    {isMarkOpen ? (
                      <div className={styles.markInline}>
                        <input
                          className={styles.deliveryInput}
                          type="date"
                          value={markOpen[mt.id].date}
                          onChange={(e) => setMarkOpen((prev) => ({ ...prev, [mt.id]: { ...prev[mt.id], date: e.target.value } }))}
                          style={{ width: 130 }}
                        />
                        <button
                          type="button"
                          className={styles.confirmDeliveryBtn}
                          onClick={() => handleMarkDone(mt.id)}
                          disabled={savingMark === mt.id}
                        >
                          {savingMark === mt.id ? '...' : 'OK'}
                        </button>
                        <button
                          type="button"
                          className={styles.deleteStockBtn}
                          onClick={() => toggleMark(mt.id)}
                        >
                          ✕
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className={[styles.addDeliveryBtn, overdue ? styles.markDoneUrgent : ''].filter(Boolean).join(' ')}
                        onClick={() => toggleMark(mt.id)}
                      >
                        {t('gedaanOp')}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ── Configuratie overnemen ──────────────────────────── */}
      {canCopy && (
        <section className={styles.section}>
          <h2 className={styles.sectionLabel}>{t('configuratieOvernemen')}</h2>
          <p className={styles.copyHint}>
            {t('copyHint')}
          </p>
          <div className={styles.copyRow}>
            <select className={styles.roleSelect} value={copySourceId} onChange={(e) => setCopySourceId(e.target.value)}>
              {allowedSites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <span style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>→</span>
            <select className={styles.roleSelect} value={copyTargetId} onChange={(e) => setCopyTargetId(e.target.value)}>
              {allowedSites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            {copySourceId === copyTargetId && (
              <span style={{ fontSize: '0.75rem', color: 'var(--color-accent-amber)' }}>{t('vanNaarVerschillend')}</span>
            )}
          </div>
          <div className={styles.copyChecks}>
            {([
              { label: t('wasprogrammas'), checked: copyPrograms, set: setCopyPrograms },
              { label: t('chemischeProducten'), checked: copyProducts, set: setCopyProducts },
              { label: t('onderhoudstaken'), checked: copyMaintenance, set: setCopyMaintenance },
              { label: t('prijsconfiguratie'), checked: copyPrices, set: setCopyPrices, warn: true },
            ] as { label: string; checked: boolean; set: (v: boolean) => void; warn?: boolean }[]).map(({ label, checked, set, warn }) => (
              <label key={label} className={styles.copyCheck}>
                <input type="checkbox" checked={checked} onChange={(e) => set(e.target.checked)} />
                {label}
                {warn && <span style={{ fontSize: '0.7rem', color: 'var(--color-accent-amber)', marginLeft: 4 }}>{t('overschrijft')}</span>}
              </label>
            ))}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4 }}>
            <button
              type="button"
              className={styles.saveBtn}
              onClick={handleCopyConfig}
              disabled={copying || copySourceId === copyTargetId}
            >
              {copying ? tCommon('bezig') : t('configuratieKopieren')}
            </button>
            {copyResult && <span style={{ fontSize: '0.875rem', color: 'var(--color-accent-teal)' }}>{copyResult}</span>}
          </div>
        </section>
      )}

      {/* ── Footer ──────────────────────────────────────────── */}
      <div className={styles.footer}>
        <button type="submit" className={styles.saveBtn} disabled={saving}>
          {saving ? `${tCommon('opslaan')}...` : tCommon('opslaan')}
        </button>
        <Link href={`/handleiding${siteId ? `?site=${siteId}` : ''}`} className={styles.helpLink}>
          {t('handleidingBekijken')}
        </Link>
      </div>
    </form>
  );
}
