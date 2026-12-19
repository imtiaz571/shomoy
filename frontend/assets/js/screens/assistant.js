/**
 * Record Assistant Screen
 * Confirmed records and general care guidance with source links.
 * Chats are saved to the account; a sidebar lists them so they can be reopened or deleted.
 */

import { el, formatDateLocalized } from '../lib/utils.js';
import { t } from '../i18n/index.js';
import { routeHref } from '../router.js';
import { SOMOY_API } from '../api/index.js';
import { icon, showToast } from '../components/ui.js';

// The open chat per family member, so switching screens and coming back reopens it.
// Cleared on sign-out (api/client.js) and when the browser tab closes.
const CURRENT_KEY = 'somoy_assistant_chat_current:';

function rememberedChat(memberId) {
  try {
    return window.sessionStorage.getItem(CURRENT_KEY + memberId);
  } catch {
    return null;
  }
}

function rememberChat(memberId, chatId) {
  try {
    if (chatId) window.sessionStorage.setItem(CURRENT_KEY + memberId, chatId);
    else window.sessionStorage.removeItem(CURRENT_KEY + memberId);
  } catch {
    // Ignore restricted sessionStorage
  }
}

function dayStart(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function groupChats(chats, lang) {
  const today = dayStart(new Date());
  const weekAgo = today - 7 * 24 * 60 * 60 * 1000;
  const groups = [
    { label: t(lang, 'assistantToday'), chats: [] },
    { label: t(lang, 'assistantLastWeek'), chats: [] },
    { label: t(lang, 'assistantOlder'), chats: [] },
  ];
  for (const chat of chats) {
    const day = dayStart(new Date(chat.updated_at));
    groups[day >= today ? 0 : day >= weekAgo ? 1 : 2].chats.push(chat);
  }
  return groups.filter((group) => group.chats.length);
}

export function renderAssistantScreen(ctx) {
  const { lang, activeMember } = ctx;
  const memberId = activeMember.id;
  const cloud = el('input', { type: 'checkbox' });

  const welcome = {
    role: 'assistant',
    lines: [window.somoyAndroid?.ui?.welcome(ctx) ?? t(lang, 'assistantWelcome', { member: activeMember.name })],
    citations: [],
  };
  /** @type {Array<{ role: 'user'|'assistant', lines: string[], citations?: any[], references?: { label: string, url: string }[] }>} */
  let messages = [welcome];
  /** @type {Array<{ id: string, title: string, updated_at: string }>} */
  let chats = [];
  let chatsState = 'loading'; // loading | ready | error
  let currentChatId = rememberedChat(memberId);
  let confirmingId = null;
  let busy = false;
  let loadingChat = false;

  const feedEl = el('div', { className: 'assistant-messages', role: 'log', 'aria-live': 'polite' });
  const listEl = el('nav', { className: 'assistant-chat-list', 'aria-label': t(lang, 'assistantChats') });
  const inputEl = el('input', {
    id: 'assistant-input',
    type: 'text',
    className: 'input',
    maxlength: 320,
    placeholder: t(lang, 'assistantPlaceholder'),
    'aria-label': t(lang, 'assistantPlaceholder'),
  });

  function renderMessages() {
    sendButton.disabled = busy || loadingChat;
    newChat.disabled = busy;
    chatsToggle.disabled = busy;
    listEl.inert = busy;
    const previousCount = feedEl.children.length;
    feedEl.innerHTML = '';
    startersBar.hidden = loadingChat || messages.length > 1;
    if (loadingChat) {
      feedEl.appendChild(el('p', { className: 'field-help' }, t(lang, 'assistantLoadingChat')));
      return;
    }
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
    if (window.somoyAndroid?.ui) {
      for (const [index, bubble] of Array.from(feedEl.children).entries()) {
        bubble.classList.add(bubble.classList.contains('msg-user') ? 'me' : 'ai');
        if (index < previousCount && index < messages.length - 1) bubble.style.animation = 'none';
      }
      if (busy) feedEl.append(el('div',{className:'msg ai typing','aria-label':t(lang,'loadingText')},
        el('span'),el('span'),el('span')));
      feedEl.scrollTo({ top: feedEl.scrollHeight,
        behavior: previousCount && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
      return;
    }
    feedEl.scrollTop = feedEl.scrollHeight;
  }

  function chatItem(chat) {
    const active = chat.id === currentChatId;
    if (chat.id === confirmingId) {
      return el(
        'div',
        { className: 'assistant-chat-item is-confirming', role: 'group' },
        el('span', { className: 'assistant-chat-confirm' }, t(lang, 'assistantDeleteConfirm')),
        el('div', { className: 'assistant-chat-confirm-actions' },
          el('button', { type: 'button', className: 'btn btn-sm btn-danger', onClick: () => deleteChat(chat.id) },
            t(lang, 'assistantDelete')),
          el('button', { type: 'button', className: 'btn btn-sm btn-secondary', onClick: () => { confirmingId = null; renderChats(); } },
            t(lang, 'assistantCancel')))
      );
    }
    return el(
      'div',
      { className: `assistant-chat-item${active ? ' is-active' : ''}` },
      el('button', {
        type: 'button',
        className: 'assistant-chat-open',
        'aria-current': active ? 'true' : null,
        title: chat.title,
        onClick: () => openChat(chat.id),
      }, chat.title),
      el('button', {
        type: 'button',
        className: 'assistant-chat-delete',
        'aria-label': `${t(lang, 'assistantDelete')}: ${chat.title}`,
        onClick: () => { confirmingId = chat.id; renderChats(); },
      }, icon('trash'))
    );
  }

  function renderChats() {
    listEl.innerHTML = '';
    if (chatsState === 'loading') {
      listEl.appendChild(el('p', { className: 'field-help assistant-chat-note' }, t(lang, 'assistantLoadingChats')));
      return;
    }
    if (chatsState === 'error') {
      listEl.append(el('p', { className: 'field-help assistant-chat-note' }, t(lang, 'assistantChatsError')),
        el('button', { type: 'button', className: 'btn btn-secondary', onClick: loadChats }, t(lang, 'actionRetry')));
      return;
    }
    if (!chats.length) {
      listEl.appendChild(el('p', { className: 'field-help assistant-chat-note' }, t(lang, 'assistantNoChats')));
      return;
    }
    for (const group of groupChats(chats, lang)) {
      listEl.appendChild(el('p', { className: 'assistant-chat-group' }, group.label));
      for (const chat of group.chats) listEl.appendChild(chatItem(chat));
    }
  }

  async function loadChats() {
    chatsState = 'loading';
    renderChats();
    try {
      const result = await SOMOY_API.listAssistantChats(memberId);
      if (chatsState !== 'loading') return;
      chats = result;
      chatsState = 'ready';
    } catch {
      if (chatsState !== 'loading') return;
      chatsState = 'error';
    }
    renderChats();
  }

  function closeSidebar() {
    layout.classList.remove('is-sidebar-open');
    chatsToggle.setAttribute('aria-expanded', 'false');
  }

  function startNewChat() {
    if (busy) return;
    currentChatId = null;
    confirmingId = null;
    loadingChat = false;
    rememberChat(memberId, null);
    messages = [welcome];
    renderMessages();
    renderChats();
    closeSidebar();
    inputEl.focus();
  }

  async function openChat(chatId) {
    if (busy) return;
    currentChatId = chatId;
    confirmingId = null;
    rememberChat(memberId, chatId);
    loadingChat = true;
    renderChats();
    renderMessages();
    closeSidebar();
    let chat = null;
    try {
      chat = await SOMOY_API.getAssistantChat(memberId, chatId);
    } catch {
      // Deleted elsewhere or unreachable: fall through to a fresh chat with a note.
    }
    if (currentChatId !== chatId) return; // another chat was opened meanwhile
    loadingChat = false;
    if (chat) {
      messages = [welcome, ...chat.messages];
    } else {
      currentChatId = null;
      rememberChat(memberId, null);
      messages = [welcome, { role: 'assistant', lines: [t(lang, 'assistantChatMissing')] }];
      renderChats();
    }
    renderMessages();
  }

  async function deleteChat(chatId) {
    try {
      await SOMOY_API.deleteAssistantChat(memberId, chatId);
    } catch (error) {
      showToast(error.message || t(lang, 'assistantChatsError'), 'error');
      confirmingId = null;
      renderChats();
      return;
    }
    chats = chats.filter((chat) => chat.id !== chatId);
    confirmingId = null;
    if (chatId === currentChatId) startNewChat();
    else renderChats();
  }

  async function askQuestion(text) {
    const clean = String(text || '').trim();
    if (!clean || busy || loadingChat) return;
    busy = true;
    closeSidebar();
    feedEl.setAttribute('aria-busy', 'true');
    messages.push({ role: 'user', lines: [clean] });
    renderMessages();

    try {
      // The Android design shows the typing dots for at least 780 ms, as its prototype does.
      const typing = window.somoyAndroid?.ui && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? new Promise((resolve) => setTimeout(resolve, 780)) : null;
      const { answer, chat } = await SOMOY_API.queryAssistant(memberId, clean, lang, currentChatId, cloud.checked);
      await typing;
      messages.push({ role: 'assistant', ...answer });
      if (chat) {
        currentChatId = chat.id;
        rememberChat(memberId, chat.id);
        chats = [chat, ...chats.filter((item) => item.id !== chat.id)];
        chatsState = 'ready';
        renderChats();
      }
    } catch {
      messages.push({ role: 'assistant', lines: [t(lang, 'assistantError')] });
    } finally {
      busy = false;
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
        if (busy || loadingChat || !inputEl.value.trim()) return;
        const val = inputEl.value;
        inputEl.value = '';
        askQuestion(val);
      },
    },
    inputEl,
    sendButton
  );

  const newChat = el('button', { type: 'button', className: 'btn btn-primary assistant-new-chat', onClick: startNewChat },
    icon('plus'), t(lang, 'assistantNewChat'));

  const sidebar = el(
    'aside',
    { className: 'assistant-sidebar', id: 'assistant-sidebar' },
    el('div', { className: 'assistant-sidebar-head' },
      el('strong', {}, t(lang, 'assistantChats')),
      el('button', {
        type: 'button',
        className: 'assistant-sidebar-close',
        'aria-label': t(lang, 'assistantCloseChats'),
        onClick: closeSidebar,
      }, icon('close'))),
    listEl
  );

  const layout = el(
    'div',
    { className: 'assistant-layout' },
    sidebar,
    el('div', { className: 'assistant-backdrop', onClick: closeSidebar }),
    el('section', { className: 'assistant-shell' }, startersBar, feedEl,
      activeMember.role === 'owner' && el('label', { className: 'checkbox-row assistant-cloud' }, cloud,
        el('span', {}, lang === 'bn' ? 'প্রশ্ন ও নথির পরীক্ষার বা ওষুধের নাম Google Gemini-তে পাঠানোর অনুমতি দিন।'
          : 'Allow Google Gemini to process questions and test or medicine names from records.')),
      composer)
  );

  const chatsToggle = el(
    'button',
    {
      type: 'button',
      className: 'btn btn-secondary assistant-chats-toggle',
      'aria-controls': 'assistant-sidebar',
      'aria-expanded': 'false',
      onClick: () => {
        layout.classList.add('is-sidebar-open');
        chatsToggle.setAttribute('aria-expanded', 'true');
        sidebar.querySelector('.assistant-sidebar-close').focus();
      },
    },
    icon('menu'),
    t(lang, 'assistantChats')
  );

  sidebar.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      closeSidebar();
      chatsToggle.focus();
    }
  });
  renderMessages();
  loadChats();
  if (currentChatId) openChat(currentChatId);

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
      ),
      el('div', { className: 'page-actions' }, newChat, chatsToggle)
    ),
    layout
  );
}
