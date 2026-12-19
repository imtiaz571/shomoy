/** Public pages for SHOMOY. */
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
  const row = (symbol, title, detail, status) => el('li', {},
    el('span', { className: 'sample-icon' }, icon(symbol, 'icon-sm')),
    el('div', {}, el('strong', {}, t(lang, title)), el('span', {}, t(lang, detail))),
    status && el('span', { className: 'sample-status' }, t(lang, status)));

  const cards = [
    ['timeline', 'navTimeline', 'rose', doses.map(([name, time, taken]) =>
      row(taken ? 'check' : 'clock', time, name, taken ? 'homePreviewTaken' : 'homePreviewDue'))],
    ['documents', 'navDocuments', 'leaf', [
      row('documents', 'homePreviewReportName', 'homePreviewReport'),
    ]],
    ['medicines', 'homePreviewLabel', 'sky', doses.map(([name, time, taken]) =>
      row(taken ? 'check' : 'clock', name, time, taken ? 'homePreviewTaken' : 'homePreviewDue'))],
  ];
  const stack = el('div', { className: 'care-stack', role: 'group', 'aria-label': t(lang, 'homeSample') });
  const sheets = cards.map(([symbol, title, color, rows], index) => {
    const id = 'sample-' + symbol;
    const button = el('button', {
      type: 'button', 'aria-controls': id,
      onClick: () => select(index),
    }, icon(symbol), t(lang, title), icon('chevronDown', 'icon-sm'));
    const list = el('ul', { id }, ...rows);
    const sheet = el('div', { className: 'care-sheet ' + color }, button, list);
    stack.append(sheet);
    return { sheet, button, list };
  });

  function select(index) {
    sheets.forEach(({ sheet, button, list }, i) => {
      const active = i === index;
      sheet.dataset.layer = (i - index + cards.length - 1) % cards.length;
      button.setAttribute('aria-expanded', String(active));
      button.setAttribute('aria-disabled', String(active));
      list.hidden = !active;
    });
    stack.dataset.active = String(index);
  }
  select(2);
  const preview = el('div', { className: 'home-preview' },
    el('div', { className: 'sample-member' }, icon('account'), t(lang, 'homePreviewMember'),
      el('span', {}, t(lang, 'homeSample'))),
    stack,
    el('span', { className: 'clock-sticker', 'aria-hidden': 'true' }, icon('clock')),
    el('span', { className: 'pill-sticker', 'aria-hidden': 'true' }),
    el('span', { className: 'star-sticker', 'aria-hidden': 'true' }, icon('sparkle')));


  return el(
    'div',
    { className: 'public-container home-content' },
    el(
      'section',
      { className: 'home-intro', 'aria-labelledby': 'home-title' },
      el('div', { className: 'home-intro-copy' },
        el('p', { className: 'home-eyebrow' }, icon('family', 'icon-sm'), t(lang, 'homeEyebrow')),
        el('h1', { id: 'home-title', className: 'hero-title' }, t(lang, 'homeTitle'), el('em', {}, t(lang, 'homeTitleEnd'))),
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
      el('h2', { id: 'home-features-title', className: 'sr-only' }, t(lang, 'homeFeaturesLabel')),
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
    el('p', {}, t(lang, 'privacyReading')),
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
