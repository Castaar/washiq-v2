'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import styles from './HandleidingContent.module.scss';

type Role = 'developer' | 'owner' | 'employee' | 'technician';

interface Props {
  role: Role;
  siteParam: string;
  fromLogin: boolean;
}

// What someone can look up: the title and the steps are in the messages
// (handleiding.onderwerp.<key>), `nav` is the menu label of the page it happens on.
interface Topic {
  key: string;
  href: string;
  nav: string;
  steps: number;
  roles: Role[];
}

const EVERYONE: Role[] = ['owner', 'employee', 'technician'];
const GROUPS: { key: string; topics: Topic[] }[] = [
  {
    key: 'dag',
    topics: [
      { key: 'inuit', href: '/logboek', nav: 'logboek', steps: 4, roles: ['employee', 'technician'] },
      { key: 'dagfiche', href: '/dagfiche', nav: 'ingave', steps: 3, roles: ['employee'] },
      { key: 'werklijst', href: '/technieker', nav: 'werklijst', steps: 3, roles: ['technician'] },
      { key: 'melden', href: '/incidenten', nav: 'melden', steps: 4, roles: ['owner', 'employee'] },
      { key: 'opdrachten', href: '/opdrachten', nav: 'opdrachten', steps: 2, roles: ['employee'] },
      { key: 'opdrachtenGeven', href: '/opdrachten', nav: 'opdrachten', steps: 3, roles: ['owner'] },
      { key: 'bezoeken', href: '/bezoeken', nav: 'bezoeken', steps: 3, roles: EVERYONE },
    ],
  },
  {
    key: 'voorraad',
    topics: [
      { key: 'bestellen', href: '/orders', nav: 'orders', steps: 4, roles: EVERYONE },
      { key: 'leveringen', href: '/leveringen', nav: 'leveringen', steps: 3, roles: EVERYONE },
      { key: 'leveranciers', href: '/leveranciers', nav: 'leveranciers', steps: 3, roles: ['owner'] },
    ],
  },
  {
    key: 'team',
    topics: [
      { key: 'planning', href: '/planning', nav: 'planning', steps: 3, roles: ['employee', 'technician'] },
      { key: 'planningMaken', href: '/planning', nav: 'planning', steps: 5, roles: ['owner'] },
      { key: 'uren', href: '/logboek', nav: 'logboek', steps: 3, roles: ['owner'] },
      { key: 'team', href: '/account', nav: 'account', steps: 4, roles: ['owner'] },
    ],
  },
  {
    key: 'beheer',
    topics: [
      { key: 'ingave', href: '/wekelijkse-ingave', nav: 'ingave', steps: 4, roles: ['owner'] },
      { key: 'onderhoud', href: '/onderhouden', nav: 'onderhoud', steps: 3, roles: ['owner', 'employee'] },
      { key: 'instellingen', href: '/instellingen', nav: 'instellingen', steps: 5, roles: ['owner'] },
      { key: 'meldingen', href: '/account', nav: 'account', steps: 3, roles: EVERYONE },
    ],
  },
];

// The few things to do first, in this order
const START: Record<Exclude<Role, 'developer'>, string[]> = {
  owner: ['leveranciers', 'instellingen', 'team', 'planningMaken', 'meldingen'],
  employee: ['meldingen', 'inuit', 'planning', 'dagfiche', 'melden'],
  technician: ['meldingen', 'inuit', 'werklijst', 'bestellen'],
};

// Pages with their own button in the bottom bar; the others sit under "Meer"
const TABS: Record<Exclude<Role, 'developer'>, string[]> = {
  owner: ['/wekelijkse-ingave', '/incidenten'],
  employee: ['/dagfiche', '/incidenten'],
  technician: ['/technieker', '/logboek', '/orders'],
};

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={[styles.chevron, open ? styles.chevronOpen : ''].filter(Boolean).join(' ')}
      aria-hidden="true"
    >
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}

export function HandleidingContent({ role, siteParam, fromLogin }: Props) {
  const router = useRouter();
  const t = useTranslations('handleiding');
  const tNav = useTranslations('nav');
  const tCommon = useTranslations('common');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [navigating, setNavigating] = useState(false);
  const [dontShow, setDontShow] = useState(false);
  const [saved, setSaved] = useState(false);

  const view = role === 'developer' ? 'owner' : role;
  const withSite = (href: string) => (siteParam ? `${href}?site=${siteParam}` : href);

  async function handleContinue() {
    setNavigating(true);
    await fetch('/api/handleiding', { method: 'POST' });
    router.push(withSite('/'));
    router.refresh();
  }

  async function handleDontShowChange(checked: boolean) {
    setDontShow(checked);
    if (checked) {
      await fetch('/api/handleiding', { method: 'POST' });
      setSaved(true);
    }
  }

  function showTopic(key: string) {
    setOpen((prev) => ({ ...prev, [key]: true }));
    // After the steps are on the page, so it scrolls to the right place
    setTimeout(() => document.getElementById(`uitleg-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.introBanner}>
        <h1 className={styles.introTitle}>{t('introTitle')}</h1>
        <p className={styles.introSubtitle}>{t('introSubtitle')}</p>
      </div>

      <section className={styles.group}>
        <h2 className={styles.groupTitle}>{t('start')}</h2>
        <p className={styles.text}>{t('startUitleg')}</p>
        <ol className={styles.startList}>
          {START[view].map((key, i) => (
            <li key={key}>
              <button type="button" className={styles.startStep} onClick={() => showTopic(key)}>
                <span className={styles.nr}>{i + 1}</span>
                {t(`onderwerp.${key}.titel`)}
              </button>
            </li>
          ))}
        </ol>
      </section>

      {GROUPS.map((group) => (
        <section key={group.key} className={styles.group}>
          <h2 className={styles.groupTitle}>{t(`groep.${group.key}`)}</h2>
          {group.topics.filter((topic) => topic.roles.includes(view)).map((topic) => {
            const isOpen = !!open[topic.key];
            const page = tNav(topic.nav);
            return (
              <div key={topic.key} id={`uitleg-${topic.key}`} className={styles.card}>
                <button
                  type="button"
                  className={styles.cardHeader}
                  onClick={() => setOpen((prev) => ({ ...prev, [topic.key]: !isOpen }))}
                  aria-expanded={isOpen}
                >
                  <span className={styles.cardTitle}>{t(`onderwerp.${topic.key}.titel`)}</span>
                  <ChevronIcon open={isOpen} />
                </button>
                {isOpen && (
                  <div className={styles.cardBody}>
                    <p className={styles.text}>{t('waar')}: <strong>{TABS[view].includes(topic.href) ? page : `${tNav('meer')} › ${page}`}</strong></p>
                    <ol className={styles.steps}>
                      {Array.from({ length: topic.steps }, (_, i) => (
                        <li key={i}><span className={styles.nr}>{i + 1}</span><span>{t(`onderwerp.${topic.key}.stap.${i + 1}`)}</span></li>
                      ))}
                    </ol>
                    <Link href={withSite(topic.href)} className={styles.openLink}>{t('openPagina', { pagina: page })} →</Link>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      ))}

      <section className={styles.group}>
        <h2 className={styles.groupTitle}>{t('vraagTitel')}</h2>
        <p className={styles.text}>{view === 'owner' ? t('vraagEigenaar') : t('vraagTekst')}</p>
      </section>

      <div className={styles.footerActions}>
        <label className={styles.dontShowLabel}>
          <input
            type="checkbox"
            className={styles.dontShowCheck}
            checked={dontShow}
            onChange={(e) => handleDontShowChange(e.target.checked)}
          />
          {t('nietMeerTonen')}
          {saved && <span className={styles.savedHint}>{t('opgeslagen')}</span>}
        </label>

        {fromLogin ? (
          <button className={styles.continueBtn} onClick={handleContinue} disabled={navigating}>
            {navigating ? tCommon('bezig') : t('begrepen')}
          </button>
        ) : (
          <Link href={withSite('/')} className={styles.backBtn}>
            {t('terugDashboard')}
          </Link>
        )}
      </div>
    </div>
  );
}
