'use client';

import { useTranslations } from 'next-intl';
import { TimeSelect } from '@/components/ui/TimeSelect/TimeSelect';
import form from '@/components/planning/VerlofAanvraag/VerlofAanvraag.module.scss';

export interface LeaveTimes { startTime: string; endTime: string }
export const WHOLE_DAY: LeaveTimes = { startTime: '', endTime: '' };

// Whole day or only a few hours, for leave on one day
export function VerlofUren({ value, onChange }: { value: LeaveTimes; onChange: (value: LeaveTimes) => void }) {
  const t = useTranslations('planning');
  const partial = !!value.startTime;
  return (
    <>
      <label className={form.field}>
        <span>{t('verlofDuur')}</span>
        <select value={partial ? 'uren' : 'dag'} onChange={(e) => onChange(e.target.value === 'uren' ? { startTime: '09:00', endTime: '12:00' } : WHOLE_DAY)}>
          <option value="dag">{t('heleDag')}</option>
          <option value="uren">{t('enkeleUren')}</option>
        </select>
      </label>
      {partial && (
        <>
          <div className={form.field}><span>{t('vanUur')}</span><TimeSelect label={t('vanUur')} value={value.startTime} onChange={(startTime) => onChange({ ...value, startTime })} /></div>
          <div className={form.field}><span>{t('totUur')}</span><TimeSelect label={t('totUur')} value={value.endTime} onChange={(endTime) => onChange({ ...value, endTime })} /></div>
        </>
      )}
    </>
  );
}
