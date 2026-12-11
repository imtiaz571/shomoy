/**
 * Record Assistant Screen
 * Confirmed records and general care guidance with source links.
 */

import { el, formatDateLocalized } from '../lib/utils.js';
import { t } from '../i18n/index.js';
import { routeHref } from '../router.js';
import { SOMOY_API } from '../api/index.js';

export function renderAssistantScreen(ctx) {
  const { lang, activeMember } = ctx;

  /** @type {Array<{ role: 'user'|'assistant', lines: string[], citations?: any[], references?: { label: string, url: string }[] }>} */
  const messages = [
    {
      role: 'assistant',
      lines: [t(lang, 'assistantWelcome', { member: activeMember.name })],
      citations: [],
    },
  ];

  const feedEl = el('div', { className: 'assistant-messages', role: 'log', 'aria-live': 'polite' });
  const inputEl = el('input', {
    id: 'assistant-input',
    type: 'text',
    className: 'input',
    maxlength: 320,
    placeholder: t(lang, 'assistantPlaceholder'),
    'aria-label': t(lang, 'assistantPlaceholder'),
  });
  let busy = false;

  function renderMessages() {
    feedEl.innerHTML = '';
    for (const msg of messages) {
      if (msg.role === 'user') {
        feedEl.appendChild(
          el('div', { className: 'msg msg-user' }, ...msg.lines.map((line) => el('p', {}, line)))
        );
      } else {
        const citationsEl =
          msg.citations && msg.citations.length > 0
            ? el(
                'div',
                { className: 'msg-citations' },
                el('span', { className: 'field-help', style: 'width: 100%;' }, t(lang, 'assistantSources')),
                ...msg.citations.map((c) => {
                  const href = c.type === 'report' ? `/reports/${c.docId}` : `/prescriptions/${c.docId}`;
                  return el(
                    'a',
                    { className: 'citation-link', href: routeHref(href) },
                    `${c.title} (${formatDateLocalized(c.date, lang)})`
                  );
                })
              )
            : null;

        feedEl.appendChild(
          el(
            'div',
            { className: 'msg msg-assistant' },
            el('div', { className: 'msg-lines' }, ...msg.lines.map((line) => el('p', {}, line))),
            citationsEl,
            msg.references?.length ? el(
              'div', { className: 'msg-citations' },
              el('span', { className: 'field-help', style: 'width: 100%;' }, t(lang, 'assistantReferences')),
              ...msg.references.map(source => el('a', {
                className: 'citation-link', href: source.url, target: '_blank', rel: 'noopener noreferrer',
              }, source.label))
            ) : null
          )
        );
      }
    }
    feedEl.scrollTop = feedEl.scrollHeight;
  }

  async function askQuestion(text) {
    const clean = String(text || '').trim();
    if (!clean || busy) return;
    busy = true;
    sendButton.disabled = true;
    feedEl.setAttribute('aria-busy', 'true');
    messages.push({ role: 'user', lines: [clean] });
    renderMessages();

    try {
      const answer = await SOMOY_API.queryAssistant(activeMember.id, clean, lang);
      messages.push({
        role: 'assistant',
        lines: answer.lines,
        citations: answer.citations,
        references: answer.references,
      });
    } catch {
      messages.push({ role: 'assistant', lines: [t(lang, 'assistantError')] });
    } finally {
      busy = false;
      sendButton.disabled = false;
      feedEl.removeAttribute('aria-busy');
      renderMessages();
    }
  }

  const starters = [
    t(lang, 'starterMedicine'),
    t(lang, 'starterConsult'),
    t(lang, 'starter1'),
    t(lang, 'starter2'),
    t(lang, 'starter3'),
    t(lang, 'starter4'),
  ];

  const startersBar = el(
    'div',
    { className: 'assistant-starters', 'aria-label': 'Starter questions' },
    ...starters.map((q) =>
      el(
        'button',
        {
          type: 'button',
          className: 'starter-btn',
          onClick: () => askQuestion(q),
        },
        q
      )
    )
  );

  const sendButton = el('button', { type: 'submit', className: 'btn btn-primary' }, t(lang, 'assistantSend'));
  const composer = el(
    'form',
    {
      className: 'assistant-composer',
      onSubmit: (e) => {
        e.preventDefault();
        if (busy) return;
        const val = inputEl.value;
        inputEl.value = '';
        askQuestion(val);
      },
    },
    inputEl,
    sendButton
  );

  renderMessages();

  return el(
    'div',
    { className: 'stack' },
    el(
      'div',
      { className: 'page-header' },
      el(
        'div',
        { className: 'page-header-copy' },
        el('h1', { className: 'page-title' }, t(lang, 'assistantTitle')),
        el('p', { className: 'page-subtitle' }, t(lang, 'assistantSubtitle', { member: activeMember.name }))
      )
    ),
    el('section', { className: 'assistant-shell' }, startersBar, feedEl, composer)
  );
}
