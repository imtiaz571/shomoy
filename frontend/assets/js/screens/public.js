/** Public pages for SOMOY. */
import { el } from '../lib/utils.js';
import { t } from '../i18n/index.js';
import { routeHref } from '../router.js';
import { icon } from '../components/ui.js';

export function renderHomePage({ lang, session }) {
  const features = [
    ['documents', 'homeRecordsTitle', 'homeRecordsBody'],
    ['medicines', 'homeMedicinesTitle', 'homeMedicinesBody'],
    ['timeline', 'homeTimelineTitle', 'homeTimelineBody'],
  ];
  const doses = [
    ['homePreviewDose1', 'homePreviewTime1', true],
    ['homePreviewDose2', 'homePreviewTime2', true],
    ['homePreviewDose3', 'homePreviewTime3', false],
  ];
  const preview = el(
    'div',
    { className: 'home-preview', 'aria-hidden': 'true' },
    el('div', { className: 'home-preview-card' },
      el('div', { className: 'home-preview-head' },
        el('span', { className: 'home-preview-avatar' }, t(lang, 'homePreviewMember').slice(0, 1)),
        el('div', {},
          el('strong', {}, t(lang, 'homePreviewMember')),
          el('span', {}, t(lang, 'homePreviewLabel')))),
      el('ul', { className: 'home-preview-doses' },
        ...doses.map(([name, time, taken]) => el('li', { className: taken ? 'is-taken' : '' },
          el('span', { className: 'home-preview-check' }, taken ? icon('check', 'icon-sm') : null),
          el('div', {}, el('strong', {}, t(lang, name)), el('span', {}, t(lang, time))),
          el('span', { className: 'home-preview-status' }, t(lang, taken ? 'homePreviewTaken' : 'homePreviewDue'))))),
      el('div', { className: 'home-preview-report' },
        icon('documents', 'icon-sm'),
        el('span', {}, t(lang, 'homePreviewReport')),
        el('strong', {}, t(lang, 'homePreviewReportName'))))
  );

  return el(
    'div',
    { className: 'public-container home-content' },
    el(
      'section',
      { className: 'home-intro', 'aria-labelledby': 'home-title' },
      el('div', { className: 'home-intro-copy' },
        el('p', { className: 'home-eyebrow' }, t(lang, 'homeEyebrow')),
        el('h1', { id: 'home-title', className: 'hero-title' }, t(lang, 'homeTitle')),
        el('p', { className: 'hero-lead' }, t(lang, 'homeLead')),
        el('div', { className: 'toolbar-group' },
          el('a', {
            className: 'btn btn-primary btn-lg',
            href: routeHref(session.signedIn ? '/dashboard' : '/register'),
          }, t(lang, session.signedIn ? 'navOpenWorkspace' : 'navRegister')),
          session.signedIn ? null : el('a', {
            className: 'btn btn-secondary btn-lg', href: routeHref('/sign-in'),
          }, t(lang, 'navSignIn'))),
        el('ul', { className: 'home-trust' },
          ...['homeTrust1', 'homeTrust2', 'homeTrust3'].map((key) =>
            el('li', {}, icon('check', 'icon-sm'), t(lang, key))))),
      preview
    ),
    el(
      'section',
      { className: 'home-features-wrap', 'aria-labelledby': 'home-features-title' },
      el('h2', { id: 'home-features-title', className: 'home-section-label' }, t(lang, 'homeFeaturesLabel')),
      el(
        'ul',
        { className: 'home-features' },
        ...features.map(([name, title, description]) => el(
          'li',
          { className: 'home-feature' },
          el('span', { className: 'home-feature-icon' }, icon(name)),
          el('h3', {}, t(lang, title)),
          el('p', {}, t(lang, description))
        ))
      )
    )
  );
}

export function renderAboutPage({ lang }) {
  return el('div', { className: 'public-container' }, el(
    'article', { className: 'prose-wrap' },
    el('h1', {}, t(lang, 'aboutTitle')),
    el('p', {}, t(lang, 'homeLead')),
    el('h2', {}, t(lang, 'aboutSection1Title')),
    el('p', {}, t(lang, 'aboutSection1Body'))
  ));
}

export function renderPrivacyPage({ lang }) {
  return el('div', { className: 'public-container' }, el(
    'article', { className: 'prose-wrap' },
    el('h1', {}, t(lang, 'livePrivacyTitle')),
    el('p', {}, t(lang, 'livePrivacyRecords')),
    el('h2', {}, t(lang, 'privacyStoreTitle')),
    el('p', {}, t(lang, 'privacyBrowser')),
    el('h2', {}, t(lang, 'privacyFirebaseTitle')),
    el('p', {}, t(lang, 'privacyFirebase'))
  ));
}

export function renderTermsPage({ lang }) {
  return el('div', { className: 'public-container' }, el(
    'article', { className: 'prose-wrap' },
    el('h1', {}, t(lang, 'termsTitle')),
    el('p', {}, t(lang, 'termsPoint1Body')),
    el('h2', {}, t(lang, 'termsPoint2Title')),
    el('p', {}, t(lang, 'termsPoint2Body')),
    el('h2', {}, t(lang, 'termsPoint3Title')),
    el('p', {}, t(lang, 'termsPoint3Body'))
  ));
}
