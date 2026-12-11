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
  return el(
    'div',
    { className: 'public-container home-content' },
    el(
      'section',
      { className: 'home-intro', 'aria-labelledby': 'home-title' },
      el('h1', { id: 'home-title', className: 'hero-title' }, t(lang, 'homeTitle')),
      el('p', { className: 'hero-lead' }, t(lang, 'homeLead')),
      el('div', { className: 'toolbar-group' },
        el('a', {
          className: 'btn btn-primary btn-lg',
          href: routeHref(session.signedIn ? '/dashboard' : '/sign-in'),
        }, t(lang, session.signedIn ? 'navOpenWorkspace' : 'navSignIn')),
        session.signedIn ? null : el('a', {
          className: 'btn btn-secondary btn-lg', href: routeHref('/register'),
        }, t(lang, 'navRegister')))
    ),
    el(
      'ul',
      { className: 'home-features' },
      ...features.map(([name, title, description]) => el(
        'li',
        { className: 'home-feature' },
        icon(name),
        el('h2', {}, t(lang, title)),
        el('p', {}, t(lang, description))
      ))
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
