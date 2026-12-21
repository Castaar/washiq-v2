'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { PhotoUpload } from '@/components/ui/PhotoUpload/PhotoUpload';
import { useToast } from '@/components/ui/Toast/ToastProvider';
import form from '@/components/planning/VerlofAanvraag/VerlofAanvraag.module.scss';

// A photo of the delivery note, and/or a short text for a delivery that isn't in the stock
export function Zendnota({ siteId, suppliers }: { siteId: string; suppliers: string[] }) {
  const t = useTranslations('leveringen');
  const router = useRouter();
  const { showToast } = useToast();
  const [supplier, setSupplier] = useState('');
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const res = await fetch('/api/stock/delivery-note', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ siteId, text, supplier, photos }),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) { setError(t('zendnotaMislukt')); return; }
    setSupplier('');
    setText('');
    setPhotos([]);
    showToast(t('leveringGeregistreerd'));
    router.refresh();
  }

  return (
    <>
      <div>
        <h2 className={form.title}>{t('zendnotaTitel')}</h2>
        <p className={form.empty}>{t('zendnotaUitleg')}</p>
      </div>
      <form className={form.form} onSubmit={submit}>
        <label className={form.field}>
          <span>{t('leverancier')}</span>
          <select value={supplier} onChange={(e) => setSupplier(e.target.value)}>
            <option value="">{t('leverancierOptioneel')}</option>
            {suppliers.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label className={[form.field, form.note].join(' ')}>
          <span>{t('zendnotaOmschrijving')}</span>
          <input type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('diversenPlaceholder')} maxLength={200} />
        </label>
        <div style={{ flexBasis: '100%' }}><PhotoUpload photos={photos} onChange={setPhotos} /></div>
        <button type="submit" className={form.submit} disabled={busy || (!text.trim() && photos.length === 0)}>{busy ? '…' : t('zendnotaOpslaan')}</button>
      </form>
      {error && <p className={form.error} role="alert">{error}</p>}
    </>
  );
}
