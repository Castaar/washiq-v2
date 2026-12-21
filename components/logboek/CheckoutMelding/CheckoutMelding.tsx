import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { forgottenCheckouts } from '@/lib/checkout';
import styles from './CheckoutMelding.module.scss';

// Shown to someone who is still checked in after their shift
export async function CheckoutMelding({ userId, link = false }: { userId: string; link?: boolean }) {
  const [open] = await forgottenCheckouts(new Date(), userId);
  if (!open) return null;
  const t = await getTranslations('logboek');
  const time = open.since.toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' });
  return (
    <div className={styles.melding} role="status">
      <strong>{t('nogIngechecktTitel')}</strong>
      <span>{t('nogIngechecktUitleg', { time })}</span>
      {link && <Link href={`/logboek?site=${open.siteId}`} className={styles.link}>{t('naarUitchecken')}</Link>}
    </div>
  );
}
