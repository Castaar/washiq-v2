'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useToast } from '@/components/ui/Toast/ToastProvider';
import type { OrderRequestData } from '@/lib/order-requests';
import styles from '@/components/leveringen/SupplierOrders/SupplierOrders.module.scss';

// The open requests from the Bestellingen page, so Leveringen shows everything that is on
// its way for this carwash
export function OpenAanvragen({ siteId, initial }: { siteId: string; initial: OrderRequestData[] }) {
  const t = useTranslations('orders');
  const { showToast } = useToast();
  const [requests, setRequests] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);

  if (requests.length === 0) return null;

  async function setStatus(id: string, status: 'besteld' | 'geleverd') {
    setBusy(id);
    const res = await fetch(`/api/orders/requests/${id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }),
    }).catch(() => null);
    setBusy(null);
    if (!res?.ok) { showToast(t('statusMislukt')); return; }
    setRequests((prev) => (status === 'geleverd' ? prev.filter((r) => r.id !== id) : prev.map((r) => (r.id === id ? { ...r, status } : r))));
  }

  return (
    <div className={styles.lines}>
      {requests.map((r) => (
        <div key={r.id} className={styles.line}>
          <div className={styles.lineInfo}>
            <span className={styles.lineName}>
              {r.item_name}
              <span className={[styles.badge, styles[r.status === 'besteld' ? 'badge_besteld' : 'badge_deels']].join(' ')}>{t(`status.${r.status}`)}</span>
            </span>
            <span className={styles.lineNums}>{[r.details, r.supplier, t('stap.aangevraagd', { name: r.requested_by_name || '—' })].filter(Boolean).join(' · ')}</span>
          </div>
          <div className={styles.deliverRow}>
            {r.status === 'aangevraagd' && <button type="button" className={styles.secondaryBtn} disabled={busy === r.id} onClick={() => setStatus(r.id, 'besteld')}>{t('status.besteld')}</button>}
            <button type="button" className={styles.primaryBtn} disabled={busy === r.id} onClick={() => setStatus(r.id, 'geleverd')}>{t('status.geleverd')}</button>
          </div>
        </div>
      ))}
      <Link href={`/orders?site=${siteId}`} className={styles.linkBtn}>{t('naarBestellingen')}</Link>
    </div>
  );
}
