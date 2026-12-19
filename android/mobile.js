import * as design from './templates.js';
import { el, getDhakaToday } from './js/lib/utils.js';
import { SOMOY_API as api } from './js/api/index.js';
import { navigate, parseRoute, replaceRoute } from './js/router.js';
import { icon, showToast, createReadOnlyBanner } from './js/components/ui.js';
import { t } from './js/i18n/index.js';
import { openManualScheduleModal } from './js/screens/medicines.js';

const paths = { home: '/dashboard', medicines: '/medicines', docs: '/timeline', assistant: '/assistant' };
const buzz = pattern => { if (!design.reducedMotion()) navigator.vibrate?.(pattern); };
const palette = ['mustard', 'pink', 'blue', 'sage'];
const tone = index => palette[index % palette.length];
const copy = (ctx, en, bn) => ctx.lang === 'bn' ? bn : en;
const action = (label, fn, className = 'textlink') => el('button', { type: 'button', className, onClick: fn }, label);
const go = (label, href, className) => action(label, () => navigate(href), className);
const title = doc => doc.title || doc.sourceFileName || doc.type;
const recordPath = doc => '/' + (doc.type === 'report' ? 'reports' : 'prescriptions') + '/' + doc.id + (doc.status === 'draft' ? '/review' : '');
const timeLabel = time => {
  const [hour, minute] = time.split(':');
  return [(Number(hour) % 12 || 12) + ':' + minute, Number(hour) < 12 ? 'AM' : 'PM'];
};
const shortName = (ctx, m) => {
  const relationship = m.relationship?.toLowerCase();
  return m.is_self ? copy(ctx, 'You', 'আমি') :
    ['father','বাবা','baba'].includes(relationship) ? copy(ctx,'Baba','বাবা') :
    ['mother','মা','ma'].includes(relationship) ? copy(ctx,'Ma','মা') : m.name.trim().split(/\s+/)[0];
};
// Timeline marker colours and icons from the reference's tlTypes (lab and rx).
const markers = {
  report: {bg:'#DFEDFA', fg:'#2C4A68', icon:'<path d="M10 3h4M11 3v5.5L5.8 18a2 2 0 0 0 1.8 3h8.8a2 2 0 0 0 1.8-3L13 8.5V3"/><path d="M8 15h8"/>'},
  prescription: {bg:'#FBEBC0', fg:'#8A6408', icon:'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>'},
};
const markerIcon = type => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (markers[type] || markers.report).icon + '</svg>';

// Only static, bundled markup goes through the HTML parser. Profile and record text uses DOM nodes.
function template(html, ctx) {
  const tmp = document.createElement('template');
  tmp.innerHTML = html;
  if (ctx.lang === 'bn') {
    for (const node of tmp.content.querySelectorAll('[data-bn]')) node.innerHTML = node.dataset.bn;
  }
  return tmp.content;
}
function page(html, ctx) {
  const node = template(html, ctx).firstElementChild;
  node.classList.add('active');
  return node;
}
function showFailure(root, ctx, error) {
  root.replaceChildren(el('p', {role:'alert'}, error.message),
    action(t(ctx.lang, 'actionRetry'), () => ctx.rerender()));
}
function badge(root, count) {
  const pill = root.closest('.phone')?.querySelector('.nav .badge');
  if (pill) {
    pill.hidden = !count;
    pill.textContent = String(count);
    pill.setAttribute('aria-label', count + ' pending');
  }
}

// movable: false for a plain directional gesture, or a function that returns
// 'take' (the row follows the finger to the right), 'resist' (the row only
// stretches a little, because the action is not available) or false.
function swipe(node, callback, movable = false) {
  let start, mode;
  let ticked = false, suppressUntil = 0;
  node.addEventListener('click', e => {
    if (e.detail && performance.now() < suppressUntil) e.stopImmediatePropagation();
  }, true);
  node.addEventListener('pointerdown', e => {
    mode = movable && movable();
    if (movable && (e.target.closest('.check') || !mode)) return;
    if (!e.isPrimary) return;
    start = [e.clientX, e.clientY];
    ticked = false;
    node.classList.remove('snap');
    e.target.setPointerCapture(e.pointerId);
  });
  if (movable) node.addEventListener('pointermove', e => {
    if (!start || !e.isPrimary) return;
    const dx = e.clientX - start[0];
    const dy = Math.abs(e.clientY - start[1]);
    if (dy > 14 && dy > Math.abs(dx)) return reset();
    if (Math.abs(dx) < 8 || Math.abs(dx) < dy) { node.style.transform = ''; return; }
    if (Math.abs(dx) > 72 && !ticked) { buzz(6); ticked = true; }
    const x = mode === 'take' && dx > 0 ? Math.min(130, dx) : Math.max(-40, Math.min(40, dx * .3));
    node.style.transform = 'translateX(' + x + 'px)';
  });
  function reset() {
    start = null;
    if (movable) {
      node.classList.add('snap');
      node.style.transform = '';
    }
  }
  node.addEventListener('pointercancel', reset);
  node.addEventListener('pointerup', e => {
    if (!start || !e.isPrimary) return;
    const dx = e.clientX - start[0], dy = e.clientY - start[1];
    if (Math.abs(dx) > 24) suppressUntil = performance.now() + 350;
    reset();
    if (Math.abs(dx) > Math.max(movable ? 72 : 48, Math.abs(dy))) callback(dx);
  });
}

function family(root, ctx) {
  const row = root.querySelector('.family-row');
  const active = ctx.activeMember;
  const buttons = ctx.members.map((m, i) => {
    const selected = active.id === m.id;
    const initials = m.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
    const label = shortName(ctx, m);
    return el('button', {
      className: selected ? 'fam sel' : 'fam', 'aria-pressed': String(selected), 'aria-label': m.name,
      onClick: () => selected ? navigate('/family') : ctx.setActiveMember(m.id),
    }, el('span', {className: 'av av-' + tone(i)[0]}, initials), el('span', {}, label));
  });
  const profiles = el('div', {className:'family-profiles'}, ...buttons);
  const add = el('button', {
    type:'button', className:'fam family-add', 'aria-label':t(ctx.lang,'familyAddBtn'),
    onClick: () => navigate('/family?add=1'),
  }, el('span', {className:'av', 'aria-hidden':'true'}, icon('plus')),
    el('span', {}, copy(ctx, 'Add member', 'সদস্য যোগ')));
  row.setAttribute('aria-label', t(ctx.lang,'navFamily'));
  row.replaceChildren(profiles, add);
  requestAnimationFrame(() => {
    const selected = profiles.querySelector('.sel');
    if (selected && profiles.scrollWidth > profiles.clientWidth) {
      profiles.scrollLeft = selected.offsetLeft - (profiles.clientWidth - selected.offsetWidth) / 2;
    }
  });
}

function shell(ctx, route, content) {
  const isOwner = () => ctx.activeMember?.role === 'owner';
  const app = el('div', {className: 'somoy-app', 'data-shell-theme': ctx.theme});
  const phone = el('main', {id:'main-content', className:'phone', tabindex:'-1'}, template(design.frame, {lang:'en'}));
  app.append(phone);
  const viewport = phone.querySelector('.viewport');
  // Snackbar from the reference: text plus an optional action, 2.6 s or 4.2 s with an action.
  const toastText = el('span', {id:'toastText'});
  const toastAction = el('button', {type:'button', id:'toastAction', hidden:true, tabindex:'-1'});
  const toast = el('div', {className:'toast', id:'toast', role:'status', 'aria-live':'polite'}, toastText, toastAction);
  phone.append(toast);
  let toastTimer, toastFn;
  const hideToast = () => { toast.classList.remove('show'); toastAction.tabIndex = -1; };
  toast.notify = (message, variant, act) => {
    clearTimeout(toastTimer);
    toastText.textContent = message;
    toastFn = act?.run;
    toastAction.hidden = !act;
    toastAction.tabIndex = act ? 0 : -1;
    if (act) toastAction.textContent = act.label;
    toast.setAttribute('role', variant === 'error' ? 'alert' : 'status');
    toast.classList.toggle('toast-error',variant === 'error');
    toast.classList.add('show');
    toastTimer = setTimeout(hideToast, act || variant === 'error' ? 4200 : 2600);
  };
  toastAction.onclick = () => { clearTimeout(toastTimer); hideToast(); toastFn?.(); };
  const nav = phone.querySelector('.nav');
  const plus = nav.querySelector('.plus');
  const sheet = phone.querySelector('#sheet');
  sheet.setAttribute('aria-hidden','true');
  const scrim = phone.querySelector('#scrim');
  const tabs = [...nav.querySelectorAll('button')];
  function simple(on) {
    app.classList.toggle('simple', on);
    document.documentElement.classList.toggle('simple-reading', on);
    const btn = viewport.querySelector('#simpleBtn');
    btn?.classList.toggle('on', on);
    btn?.setAttribute('aria-pressed', String(on));
  }
  function closeSheet() {
    if (!app.classList.contains('sheet-open')) return;
    app.classList.remove('sheet-open');
    sheet.inert = true;
    sheet.setAttribute('aria-hidden','true');
    viewport.inert = nav.inert = false;
    sheet.style.transform = scrim.style.opacity = '';
    plus.focus({ preventScroll:true });
  }
  design.motion(phone, closeSheet);
  design.pullToRefresh(phone, () => { buzz(10); (ctx.refresh || ctx.rerender).call(ctx); });
  plus.onclick = () => {
    buzz(8);
    app.classList.add('sheet-open');
    sheet.inert = false;
    sheet.removeAttribute('aria-hidden');
    viewport.inert = nav.inert = true;
    sheet.querySelector('button').focus({preventScroll:true});
  };
  scrim.onclick = closeSheet;
  phone.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
  phone.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn || btn.disabled) return;
    if (btn.matches('[data-goto],[data-add],.fam,#simpleBtn,#langBtn')) buzz(6);
    if (btn.id === 'langBtn') ctx.toggleLang().then(() => showToast(copy(ctx,'Showing in English','বাংলায় দেখানো হচ্ছে')))
      .catch(error => showToast(error.message, 'error'));
    if (btn.id === 'simpleBtn') {
      const on = !app.classList.contains('simple');
      simple(on);
      localStorage.setItem('somoy_simple', on ? '1' : '0');
      showToast(on ? copy(ctx,'Simple mode — bigger text, fewer things','সহজ মোড — বড় লেখা, কম জিনিস') : copy(ctx,'Simple mode off','সহজ মোড বন্ধ'));
    }
    if (isOwner() && btn.dataset.add) {
      closeSheet();
      navigate(btn.dataset.add === 'rx' ? '/prescriptions/upload' : '/reports/upload');
    }
    const target = paths[btn.dataset.goto];
    if (target && btn.getAttribute('aria-current') === 'page' &&
        viewport.querySelector('#screen-' + btn.dataset.goto)) viewport.scrollTo({top:0, behavior: design.reducedMotion() ? 'auto' : 'smooth'});
    else if (target) navigate(target);
  });
  // Text outside the viewport (nav and sheet) follows the language without rebuilding the shell.
  function applyLang() {
    if (app.dataset.shellLang === ctx.lang) return;
    app.dataset.shellLang = ctx.lang;
    app.classList.toggle('lang-bn', ctx.lang === 'bn');
    for (const node of [...nav.querySelectorAll('[data-en]'), ...sheet.querySelectorAll('[data-en]')])
      node.innerHTML = ctx.lang === 'bn' ? node.dataset.bn : node.dataset.en;
    plus.setAttribute('aria-label', copy(ctx, 'Add a prescription or report', 'প্রেসক্রিপশন বা রিপোর্ট যোগ করুন'));
    sheet.setAttribute('aria-label', copy(ctx, 'Add a photo', 'ছবি যোগ করুন'));
  }
  const tabOf = name => name === 'dashboard' ? 0 : name === 'medicines' ? 1 : name === 'assistant' ? 4 :
    ['documents','timeline'].includes(name) || /^(rx|report)-/.test(name) ? 3 : -1;
  let previous = null;
  app.updateRoute = (next, node) => {
    closeSheet();
    applyLang();
    const owner = isOwner();
    app.dataset.shellMember = ctx.activeMember?.id || '';
    plus.disabled = !owner;
    const name = next.name;
    const tab = tabOf(name);
    // Same route again (member, language or pull-to-refresh): update in place, as the reference does.
    const key = next.path + '?' + new URLSearchParams(next.query || {});
    const stay = previous?.key === key;
    // Tabs slide by order; a sub-screen pushes in from the right and the way back comes from the left.
    const dir = !previous || stay ? 1 : tab >= 0 && previous.tab >= 0 ? (tab < previous.tab ? -1 : 1) : tab < 0 ? 1 : -1;
    phone.style.setProperty('--enter-x', (dir * 26) + 'px');
    previous = {tab, key};
    nav.style.setProperty('--nav-i', Math.max(0, tab));
    nav.querySelector('.nav-indicator').hidden = tab < 0;
    tabs.forEach((button, i) => {
      button.classList.toggle('active', i === tab);
      if (i === tab) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    const scroll = viewport.scrollTop;
    let screenNode;
    if (node.classList.contains('screen')) {
      screenNode = node;
    } else if (name === 'assistant') {
      screenNode = ask(ctx, node);
    } else {
      screenNode = el('div', {className:'screen active extra'});
      if (name === 'rx-review' || name === 'report-review') {
        screenNode.classList.add('verify-flow');
        screenNode.append(template(design.review, ctx));
        if (name === 'report-review') screenNode.querySelector('.steps .s:last-child span').textContent = copy(ctx, 'Report', 'রিপোর্ট');
      }
      const legacy = el('div', {className:'legacy stack'});
      if (ctx.activeMember && !owner) legacy.append(createReadOnlyBanner(ctx.lang));
      legacy.append(node);
      screenNode.append(legacy);
    }
    screenNode.classList.toggle('stay', stay);
    viewport.replaceChildren(screenNode);
    if (!owner) viewport.querySelectorAll('[data-add]').forEach(button => {button.disabled = true;});
    simple(localStorage.getItem('somoy_simple') === '1');
    viewport.scrollTop = stay ? scroll : 0;
    badge(viewport, ctx.pendingReviewCount);
  };
  app.updateRoute(route, content);
  return app;
}

function welcome(ctx) {
  const name = ctx.session.account.name;
  return copy(ctx,
    'Assalamu alaikum' + (name ? ', ' + name : '') + '. I can explain reports in simple Bangla and answer from ' + ctx.activeMember.name + '’s confirmed records. I never diagnose or change a dose.',
    'আসসালামু আলাইকুম' + (name ? ', ' + name : '') + '। আমি রিপোর্ট সহজ বাংলায় বুঝিয়ে দিতে পারি এবং ' + ctx.activeMember.name + ' এর যাচাই করা তথ্য থেকে উত্তর দিই। আমি কখনো রোগ নির্ণয় বা ডোজ বদলাই না।');
}

function ask(ctx, node) {
  const screen = page(design.ask, ctx);
  const feed = node.querySelector('.assistant-messages');
  const composer = node.querySelector('.assistant-composer');
  const starters = node.querySelector('.assistant-starters');
  const controls = node.querySelector('.page-actions');
  const sidebar = node.querySelector('.assistant-sidebar');
  const layout = node.querySelector('.assistant-layout');
  const backdrop = node.querySelector('.assistant-backdrop');
  const send = composer.querySelector('button');
  feed.className = 'chat';
  composer.className = 'askbar';
  composer.querySelector('input').className = '';
  composer.querySelector('input').placeholder = copy(ctx,'Ask about a report or medicine…','রিপোর্ট বা ওষুধ সম্পর্কে জিজ্ঞাসা করুন…');
  send.className = 'send';
  send.setAttribute('aria-label', send.textContent);
  send.replaceChildren(template(design.send, ctx));
  starters.className = 'chips';
  const prompts = [copy(ctx,'Explain my latest report','শেষ রিপোর্টটি বুঝিয়ে দিন'),
    copy(ctx,'Explain my medicines · বাংলায়','আমার ওষুধগুলো বুঝিয়ে দিন')];
  starters.replaceChildren(...prompts.map(q => action(q, () => {
    composer.querySelector('input').value = q;
    composer.requestSubmit();
  }, 'chip')));
  screen.append(feed, starters);
  const cloud = node.querySelector('.assistant-cloud');
  if (cloud) screen.append(cloud);
  screen.append(composer);
  const tools = el('div', {className:'legacy ask-tools'}, controls);
  screen.querySelector('.head').append(tools);
  layout.replaceChildren(sidebar, backdrop);
  layout.classList.add('legacy', 'chat-drawer');
  screen.append(layout);
  return screen;
}

function dayName(ctx) {
  return new Intl.DateTimeFormat(ctx.lang, {weekday:'long', timeZone:'Asia/Dhaka'}).format(new Date());
}

function home(ctx) {
  const root = page(design.home, ctx);
  const find = selector => root.querySelector(selector);
  const member = ctx.activeMember;
  const date = getDhakaToday();
  const hour = Number(new Intl.DateTimeFormat('en-GB', {hour:'2-digit', timeZone:'Asia/Dhaka'}).format(new Date()));
  find('.hello small').textContent = hour < 12 ? copy(ctx,'Good morning','শুভ সকাল')
    : hour < 17 ? copy(ctx,'Good afternoon','শুভ অপরাহ্ণ') : copy(ctx,'Good evening','শুভ সন্ধ্যা');
  find('.hello b').textContent = ctx.session.account.name || ctx.session.account.email || member.name;
  find('#langBtn').textContent = copy(ctx, 'বাং', 'EN');
  find('#langBtn').setAttribute('aria-label', t(ctx.lang,'langSwitchAria'));
  family(root, ctx);
  swipe(find('.ringwrap'), dx => {
    const i = ctx.members.findIndex(m => m.id === member.id);
    const target = ctx.members[(i + (dx < 0 ? 1 : -1) + ctx.members.length) % ctx.members.length];
    if (target.id !== member.id) ctx.setActiveMember(target.id);
  });
  const draw = design.ringController(root, member.name);
  find('.ringwrap').classList.add('loading');
  const primary = find('#nextDoseBtn');
  const line = find('#nextLine');
  primary.disabled = true;
  find('#nextDoseText').textContent = t(ctx.lang, 'loadingText');
  find('.verify').hidden = true;
  find('.assistant h3').textContent = copy(ctx, 'Ask SHOMOY', 'SHOMOY-কে জিজ্ঞাসা করুন');
  find('.assistant p').textContent = t(ctx.lang, 'assistantSubtitle', {member: member.name});
  const who = (ctx.session.account.name || ctx.session.account.email || '?').trim();
  find('.top').prepend(el('button', {className:'circle-btn avatar', type:'button',
    'aria-label': t(ctx.lang,'navAccount'), onClick: () => { buzz(6); navigate('/account'); }},
    [...who][0].toLocaleUpperCase()));
  const rows = ctx.members.map((m,i) => {
    const dot = el('span', {className:'dot'});
    const bar = el('i');
    bar.style.background = dot.style.background = 'var(--' + tone(i) + ')';
    const sub = el('small', {}, m.relationship);
    const frac = el('span', {className:'frac'}, '—');
    find('#familyRows').append(el('button', {className:'prow', onClick: () =>
      member.id === m.id ? navigate('/medicines') : ctx.setActiveMember(m.id)},
      dot, el('span', {className:'grow'}, el('b', {}, m.name), sub, el('span', {className:'bar'},bar)), frac));
    return doses => {
      const taken = doses.filter(d=>d.log?.status === 'taken').length;
      const left = doses.filter(d=>!d.log?.status).length;
      const total = doses.length;
      frac.textContent = total ? taken + '/' + total : '—';
      bar.style.width = total ? (100 * taken / total) + '%' : '0%';
      sub.textContent = [!total ? copy(ctx,'No daily medicine','আজ ওষুধ নেই') :
        left ? copy(ctx,left + (left === 1 ? ' dose' : ' doses') + ' left today', 'আজ বাকি ' + left + ' ডোজ') :
        taken === total ? copy(ctx,'All doses done','সব ডোজ নেওয়া হয়েছে') : copy(ctx,'No pending doses','আর কোনো ডোজ বাকি নেই'),m.relationship].filter(Boolean).join(' · ');
    };
  });

  function update(data) {
    const { doses, awaitingReview } = data;
    rows[ctx.members.findIndex(m=>m.id === member.id)](doses);
    draw({name:member.name,doses});
    const pending = doses.filter(d => !d.log?.status);
    const next = pending.find(d => !d.upcoming && !(Date.parse(d.snoozedUntil) > Date.now())) || pending[0];
    const schedule = next?.schedule;
    const canTake = member.role === 'owner' && next && !next.upcoming;
    // Everything due at the same time as the next dose is marked together, as the alarm lists it.
    const together = canTake ? pending.filter(d => d.schedule.time === schedule.time && !d.upcoming &&
      !(Date.parse(d.snoozedUntil) > Date.now())) : [];
    const group = canTake ? (together.includes(next) ? together : [next]) : [];
    const done = doses.length > 0 && doses.every(d=>d.log?.status === 'taken');
    find('.ringwrap').classList.remove('loading');
    primary.classList.toggle('done', done || !doses.length);
    primary.disabled = false;
    primary.querySelector('svg').toggleAttribute('hidden', !canTake && !done);
    find('#nextDoseText').textContent = group.length > 1
      ? copy(ctx, 'Mark ' + group.length + ' medicines taken', group.length + 'টি ওষুধ খাওয়া হয়েছে')
      : canTake ? copy(ctx, 'Mark ' + schedule.medicineName + ' taken', schedule.medicineName + ' খাওয়া হয়েছে')
      : done ? copy(ctx,'All doses done today','আজকের সব ওষুধ শেষ')
      : !doses.length ? copy(ctx,'No medicine today','আজ কোনো ওষুধ নেই') : t(ctx.lang,'dashViewAllMeds');
    const who = el('b', {}, shortName(ctx, member));
    if (schedule) {
      // Reference: the first part of the instruction, in lower case ("after dinner").
      const when = schedule.mealInstructions?.split('·')[0].trim();
      line.replaceChildren(copy(ctx,'Next dose ', 'পরের ডোজ '), el('b', {}, timeLabel(schedule.time).join(' ')),
        ' · ' + (when ? when.toLowerCase() : schedule.medicineName));
    } else if (done) line.replaceChildren('শেষ · ', who, copy(ctx, ' is done for today', ' আজকের জন্য শেষ'));
    else if (!doses.length) line.replaceChildren(member.name + copy(ctx, ' has ', '-এর '),
      el('b', {}, copy(ctx, 'no daily doses', 'প্রতিদিনের ওষুধ নেই')), copy(ctx, ' right now', ''));
    else line.textContent = copy(ctx,'No pending doses','আর কোনো ডোজ বাকি নেই');
    primary.onclick = async () => {
      if (!canTake) return navigate('/medicines');
      if (getDhakaToday() !== date) return ctx.rerender();
      primary.disabled = true;
      let done = 0;
      try {
        for (const dose of group) {
          await api.logDose(member.id, dose.schedule.id, date, 'taken');
          dose.log = {status:'taken'};
          done++;
        }
      } catch (error) {
        showToast(error.message,'error');
      }
      if (!root.isConnected) return;
      update(data);
      if (!done) return;
      if (done === 1) return doseFeedback(ctx, primary, group[0].schedule, doses);
      buzz(14);
      if (doses.every(d => d.log?.status === 'taken')) {
        setTimeout(() => { if (primary.isConnected) design.burst(primary); }, 120);
        showToast(copy(ctx,'All doses done — well done','আজকের সব ওষুধ নেওয়া হয়েছে'));
      } else showToast(copy(ctx, done + ' medicines marked taken', done + 'টি ওষুধ খাওয়া হয়েছে'));
    };
    const check = find('.verify');
    const count = awaitingReview.length;
    badge(root,count);
    check.hidden = !count || member.role !== 'owner';
    if (count) {
      const noun = awaitingReview[0].type === 'report' ? 'report' : 'prescription';
      check.querySelector('h3').textContent = copy(ctx, count + (count === 1 ? ' ' + noun + ' needs your check' : ' records need your check'), count + 'টি নথি যাচাই বাকি');
      check.querySelector('p').textContent = title(awaitingReview[0]) + ' · ' + member.name +
        copy(ctx,'. Check the original before confirming.', '। নিশ্চিত করার আগে মূল নথির সঙ্গে মিলিয়ে নিন।');
      check.onclick = () => navigate(recordPath(awaitingReview[0]));
    }
  }
  api.getDashboard(member.id, date).then(update).catch(error => showFailure(root,ctx,error));
  ctx.members.forEach((m,i) => {
    if (m.id !== member.id) api.getMedicinesView(m.id,date,{includeHistory:false})
      .then(data => rows[i](Object.values(data.groups).flat())).catch(()=>{ /* Leave unavailable counts as a dash. */ });
  });
  return root;
}

function doseFeedback(ctx, anchor, schedule, doses) {
  buzz(14);
  if (doses.every(d => d.log?.status === 'taken')) {
    setTimeout(() => { if (anchor.isConnected) design.burst(anchor); },120);
    showToast(copy(ctx,'All doses done — well done','আজকের সব ওষুধ নেওয়া হয়েছে'));
  } else showToast(copy(ctx, [schedule.medicineName,schedule.strength].filter(Boolean).join(' ') + ' marked taken',
    [schedule.medicineName,schedule.strength].filter(Boolean).join(' ') + ' খাওয়া হয়েছে'));
}

function emptyCard(ctx, heading, hint) {
  return el('div',{className:'tl-empty'},template(design.emptyMark,ctx),
    el('h3',{},heading),ctx.activeMember.role === 'owner' ? el('p',{},hint) : null);
}

function medicines(ctx, take) {
  const root = page(design.medicines,ctx);
  const member = ctx.activeMember;
  const owner = member.role === 'owner';
  const date = getDhakaToday();
  const list = root.querySelector('#doseList');
  root.querySelector('#medWho').textContent = member.name + ' · ' + dayName(ctx);
  root.querySelector('.head p').textContent = owner ? copy(ctx,'Tap the circle when a dose is taken. Tap a medicine for more actions.', 'ওষুধ নিলে বৃত্তে চাপ দিন। অন্য অপশনের জন্য ওষুধের নামে চাপ দিন।') : t(ctx.lang,'readOnlyBannerBody');
  if (owner) list.before(el('div',{className:'quick-links med-links'},
    go(t(ctx.lang,'actionAddPrescription'),'/prescriptions/upload','chip'),
    action(t(ctx.lang,'medsAddManual'),()=>openManualScheduleModal(ctx,()=>ctx.rerender()),'chip')));
  list.textContent = t(ctx.lang,'loadingText');
  root.append(go(copy(ctx,'Schedule, stock & reminders','সময়সূচি, মজুত ও রিমাইন্ডার'),'/medicines?manage=1','pill'));
  api.getMedicinesView(member.id,date,{includeHistory:false}).then(data=>{
    const doses = Object.values(data.groups).flat().sort((a, b) => a.schedule.time.localeCompare(b.schedule.time));
    list.replaceChildren();
    // Several medicines at one time get a heading with "Mark all taken"; each can still be ticked alone.
    const rows = new Map();
    let groupFor = null;
    if (!doses.length) list.append(emptyCard(ctx,t(ctx.lang,'medsNoDoses'),
      copy(ctx,'Add a prescription or medicine above.','উপরে প্রেসক্রিপশন বা ওষুধ যোগ করুন।')));
    for (const item of doses) {
      const s = item.schedule;
      const [time, period] = timeLabel(s.time);
      if (!rows.has(s.time)) {
        rows.set(s.time, []);
        const same = doses.filter(d => d.schedule.time === s.time);
        groupFor = same.length > 1 ? doseGroup(ctx, member, owner, date, s.time, same, rows.get(s.time), doses, root) : null;
        if (groupFor) list.append(groupFor);
      }
      const name = [s.medicineName,s.strength].filter(Boolean).join(' ');
      const check = el('button',{className:'check', 'aria-label': t(ctx.lang,'btnTakeDose') + ' ' + name + ' ' + s.time});
      check.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path pathLength="1" d="M4 12.5 9.5 18 20 6.5"/></svg>';
      const meta = el('p');
      const grow = el('button',{className:'grow','aria-expanded':'false'}, el('b',{},name),meta);
      const card = el('div',{className:'dose'},el('span',{className:'when'},el('b',{},time),el('small',{},period)),grow,check);
      const actions = el('div',{className:'quick-links dose-tools', hidden:true},
        action(t(ctx.lang,'btnSkipDose'),()=>save('skipped'),'chip'),
        action(t(ctx.lang,'btnSnoozeDose'),()=>save('snooze'),'chip'));
      const wrap = el('div',{className:'dose-wrap'},el('div',{className:'dose-bg','aria-hidden':'true'},'✓ '+t(ctx.lang,'doseTaken')),card);
      list.append(wrap,actions);
      // Opened from an alarm: bring that time's doses into view and mark them.
      if (s.time === take && !list.querySelector('.rang')) {
        const target = groupFor || wrap;
        target.classList.add('rang');
        requestAnimationFrame(() => target.scrollIntoView({block:'center', behavior: design.reducedMotion() ? 'auto' : 'smooth'}));
      }
      const paint = () => {
        const status = item.log?.status;
        const taken = status === 'taken';
        card.classList.toggle('taken',taken);
        check.disabled = !owner || !!status || item.upcoming;
        check.setAttribute('aria-pressed',String(taken));
        check.setAttribute('aria-label',[t(ctx.lang, status ? taken ? 'doseTaken':'doseSkipped' : 'btnTakeDose'),name,s.time].join(' '));
        grow.disabled = check.disabled;
        const snooze = Date.parse(item.snoozedUntil) > Date.now() ? t(ctx.lang,'doseSnoozed',{time:new Date(item.snoozedUntil).toLocaleTimeString(ctx.lang,{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Dhaka'})}) : '';
        meta.textContent = [status && !taken ? t(ctx.lang,status === 'missed' ? 'doseMissed' : 'doseSkipped') : '',!status && snooze,s.dose,s.mealInstructions].filter(Boolean).join(' · ');
      };
      async function save(status, quiet = false) {
        if (check.disabled) return false;
        if (date !== getDhakaToday()) return ctx.rerender();
        check.disabled = grow.disabled = true;
        actions.hidden = true;
        grow.setAttribute('aria-expanded','false');
        try {
          if (status === 'snooze') item.snoozedUntil = (await api.snoozeDose(member.id,s.id,date)).snoozedUntil;
          else {
            await api.logDose(member.id,s.id,date,status);
            item.log = {status};
            if (root.isConnected && status === 'taken') {
              card.classList.add('just');
              if (!quiet) doseFeedback(ctx, check, s, doses);
            }
          }
        } catch (error) { showToast(error.message,'error'); paint(); return false; }
        paint();
        rows.get(s.time).refresh?.();
        return true;
      }
      paint();
      rows.get(s.time).push({item, save, check, ready: () => !check.disabled});
      grow.onclick = () => { actions.hidden = !actions.hidden; grow.setAttribute('aria-expanded',String(!actions.hidden)); };
      check.onclick = () => save('taken');
      // Right = taken, as in the reference. Its left-swipe Undo needs a way to clear a logged
      // dose, which the API does not offer, so a logged row only stretches and says so.
      swipe(card,dx=>{
        if (!item.log?.status) { if (dx>0) setTimeout(()=>{if (card.isConnected) save('taken');},60); return; }
        showToast(dx>0 && item.log.status === 'taken' ? copy(ctx, name + ' is already taken', name + ' আগেই খাওয়া হয়েছে') :
          copy(ctx,'A logged dose can’t be undone here yet','নথিভুক্ত ডোজ এখানে এখনো বাতিল করা যায় না'));
      },() => owner && !item.upcoming && (item.log?.status ? 'resist' : 'take'));
    }
    for (const s of data.schedules.filter(s=>s.refillDue)) {
      list.append(el('div',{className:'card refill'},el('h3',{},s.medicineName),el('p',{},t(ctx.lang,'medsRefillNeeded'))));
    }
  }).catch(error=>showFailure(list,ctx,error));
  return root;
}

// Heading for one time of day with several medicines: "8:00 AM · 3 medicines  [Mark all taken]".
// Doses are logged one after another; a failure stops there and leaves the rest untouched.
function doseGroup(ctx, member, owner, date, clock, same, entries, doses, root) {
  const [time, period] = timeLabel(clock);
  const button = action('', async () => {
    const ready = entries.filter(entry => entry.ready());
    if (!ready.length) return;
    if (date !== getDhakaToday()) return ctx.rerender();
    button.disabled = true;
    let done = 0;
    for (const entry of ready) {
      if (!(await entry.save('taken', true))) break;
      done++;
    }
    if (!done || !root.isConnected) return refresh();
    buzz(14);
    const anchor = ready[done - 1].check;
    if (doses.every(d => d.log?.status === 'taken')) {
      setTimeout(() => { if (anchor.isConnected) design.burst(anchor); }, 120);
      showToast(copy(ctx,'All doses done — well done','আজকের সব ওষুধ নেওয়া হয়েছে'));
    } else showToast(copy(ctx, done + (done === 1 ? ' medicine' : ' medicines') + ' marked taken', done + 'টি ওষুধ খাওয়া হয়েছে'));
    refresh();
  }, 'chip take-all');
  const count = el('small');
  const head = el('div',{className:'dose-group'},el('span',{},el('b',{},time + ' ' + period),count),button);
  function refresh() {
    const ready = entries.filter(entry => entry.ready()).length;
    count.textContent = ' · ' + copy(ctx, same.length + ' medicines', same.length + 'টি ওষুধ');
    button.textContent = ready ? copy(ctx, 'Mark all ' + ready + ' taken', ready + 'টি খাওয়া হয়েছে') : copy(ctx, 'All logged', 'সব নথিভুক্ত');
    button.disabled = !owner || !ready;
    button.hidden = !owner;
  }
  entries.refresh = refresh;
  requestAnimationFrame(refresh);
  return head;
}

function reports(ctx, initial) {
  const root = page(design.docs,ctx);
  const member = ctx.activeMember;
  const grid = root.querySelector('#docGrid');
  const timeline = root.querySelector('#timeline');
  family(root,ctx);
  function select(view) {
    paths.docs = view === 'timeline' ? '/timeline' : '/documents';
    for (const panel of root.querySelectorAll('.docs-panel')) panel.style.setProperty('--panel-x',view === 'timeline' ? '22px' : '-22px');
    root.querySelector('.seg').dataset.active = view;
    root.querySelectorAll('[data-view]').forEach(btn => btn.setAttribute('aria-selected', String(btn.dataset.view === view)));
    grid.parentElement.classList.toggle('active', view === 'photos');
    timeline.parentElement.classList.toggle('active', view === 'timeline');
  }
  root.querySelectorAll('[data-view]').forEach(btn => { btn.onclick = () => {
    if (btn.getAttribute('aria-selected') === 'true') return;
    buzz(6);
    select(btn.dataset.view);
  }; });
  select(initial);
  grid.textContent = timeline.textContent = t(ctx.lang,'loadingText');
  root.append(el('div',{className:'quick-links'},
    go(copy(ctx,'Search & manage','খুঁজুন ও সম্পাদনা করুন'),'/documents?library=1'),
    go(copy(ctx,'Trends & filters','প্রবণতা ও ফিল্টার'),'/timeline?trends=1')));
  api.listDocuments(member.id).then(records=>{
    grid.replaceChildren();
    timeline.replaceChildren();
    badge(root,records.filter(doc=>doc.status==='draft').length);
    if (!records.length) {
      for (const panel of [timeline,grid]) panel.append(emptyCard(ctx,t(ctx.lang,'docsEmptyTitle'),
        copy(ctx,'Tap the pink + to add the first report or prescription.','গোলাপি + চেপে প্রথম রিপোর্ট বা প্রেসক্রিপশন যোগ করুন।')));
      return;
    }
    let month, group;
    for (const doc of records) {
      const pending = doc.status === 'draft';
      const state = pending ? 'wait' : 'ok';
      const label = pending ? copy(ctx,'Needs your check','যাচাই বাকি') : t(ctx.lang,'statusConfirmed');
      const color = pending ? 'mustard' : doc.type === 'report' ? 'blue' : 'sage';
      const date = doc.documentDate === getDhakaToday() ? copy(ctx,'Today','আজ') :
        doc.documentDate ? new Intl.DateTimeFormat(ctx.lang === 'bn' ? 'bn-BD' : 'en-GB',
          {day:'numeric',month:'short'}).format(new Date(doc.documentDate+'T12:00:00')) : '—';
      const open = () => navigate(recordPath(doc));
      const paper = el('span',{className:'paper',style:'background:var(--'+color+'-soft)'},
        ...['ph','pl','pl short','pl','pl short'].map(className=>el('span',{className})));
      if (pending || doc.type === 'prescription') paper.append(template(design.handwriting,ctx));
      if (doc.hasThumbnail) api.getThumbnailUrl(member.id,doc.id).then(url=>{
        if (url) paper.replaceChildren(el('img',{src:url,alt:''}));
      }).catch(()=>{ /* Retain the paper illustration. */ });
      grid.append(el('button',{className:'doc',onClick:open},paper,el('b',{},title(doc)),
        el('small',{},member.name+' · '+date),el('span',{className:'tag '+state},label)));
      const key = doc.documentDate?.slice(0,7) || '';
      if (month !== key) {
        month = key;
        const heading = key ? new Intl.DateTimeFormat(ctx.lang,{month:'long',year:'numeric'}).format(new Date(key+'-01T12:00:00')) : '—';
        group = el('div',{className:'tl-group'},el('div',{className:'tl-month'},heading));
        timeline.append(group);
      }
      const detail = el('span',{className:'tl-detail-in'});
      const card = el('button',{className:'tl-card'},
        el('span',{className:'tl-top'},el('span',{className:'tl-date'},date),el('span',{className:'tl-chip '+state},pending ? copy(ctx,'Awaiting check','যাচাই বাকি') : label)),
        el('span',{className:'tl-title'},title(doc),pending?null:icon('chevronDown','chev')),
        el('span',{className:'tl-sum'},[doc.facility,doc.doctorName].filter(Boolean).join(' · ') || t(ctx.lang,doc.type==='report'?'typeReport':'typePrescription')),
        pending?el('span',{className:'tl-check'},copy(ctx,'Tap to check →','যাচাই করুন →')):el('span',{className:'tl-detail'},detail));
      const link = go(copy(ctx,'Open record','নথি খুলুন'),recordPath(doc));
      link.hidden = true;
      if (pending) card.onclick = open;
      else {
        card.setAttribute('aria-expanded','false');
        card.onclick = async () => {
          const other = timeline.querySelector('.tl-card.open');
          if (other && other !== card) {
            other.classList.remove('open');
            other.setAttribute('aria-expanded','false');
            other.nextElementSibling.hidden = true;
          }
          const expanded = card.classList.toggle('open');
          if (expanded) buzz(5);
          card.setAttribute('aria-expanded',String(expanded));
          link.hidden = !expanded;
          if (!expanded || detail.childElementCount) return;
          const info = el('span',{className:'tl-detail-p'},t(ctx.lang,'loadingText'));
          detail.append(info);
          try {
            const {document: full} = await api.getDocument(member.id,doc.id,{includePreview:false});
            const rows = doc.type === 'report' ? full.results.map(r=>[r.testName,r.result,r.unit].filter(Boolean).join(' ')) :
              full.medicines.map(m=>[m.name,m.strength,m.prescribedDose].filter(Boolean).join(' '));
            info.textContent = rows.join(' · ') || title(doc);
          } catch(error) { info.textContent = error.message; }
        };
      }
      const kind = markers[doc.type] || markers.report;
      const marker = el('span',{className:'tl-icon',style:'background:'+kind.bg+';color:'+kind.fg});
      marker.innerHTML = markerIcon(doc.type);
      group.append(el('div',{className:'tl-item in '+state},el('span',{className:'tl-rail'},marker),
        el('div',{className:'timeline-body'},card,link)));
    }
  }).catch(error=>{showFailure(grid,ctx,error);showFailure(timeline,ctx,error);});
  return root;
}

// One extracted row as the reference's read-row card. Every field stays in the
// row and can be opened and edited; rows that need attention start open.
function reviewRow(ctx, row) {
  const fields = [...row.querySelectorAll('input,textarea,select')].filter(f => f.type !== 'checkbox');
  const uncertain = row.classList.contains('has-uncertain');
  const name = el('b');
  const conf = el('span',{className:'conf low'},copy(ctx,'Check this one','এটি যাচাই করুন'));
  const values = el('p',{className:'review-values'});
  const edit = el('span',{className:'review-edit'});
  const summary = el('summary',{},el('span',{className:'r-top'},name,conf),values,edit);
  const details = el('details',{className:'review-fields'},summary,...row.childNodes);
  row.classList.add('read-row');
  function update() {
    const missing = !fields[0]?.value.trim() || !fields[1]?.value.trim();
    name.textContent = fields[0]?.value.trim() || copy(ctx,'Check this entry','তথ্য যাচাই করুন');
    // Only say "check" when the reading is unclear or incomplete; nothing claims a confidence it lacks.
    conf.hidden = !uncertain && !missing;
    values.textContent = fields.slice(1).map(f => f.value.trim()).filter(Boolean).join(' · ') ||
      copy(ctx,'Tap to add the details','বিস্তারিত যোগ করতে চাপ দিন');
    edit.textContent = details.open ? copy(ctx,'Done','হয়েছে') : copy(ctx,'Edit','সম্পাদনা');
  }
  details.open = uncertain || !fields[0]?.value || !fields[1]?.value;
  update();
  details.addEventListener('input',update);
  details.addEventListener('toggle',update);
  row.append(details);
}

function review(ctx, doc, source, editor) {
  const unavailable = source.querySelector(':scope > .notice');
  if (unavailable) {
    // No image to show: the reference's paper sketch stands in, with the real notice under it.
    source.classList.add('scan');
    unavailable.before(template(design.paper, ctx));
    unavailable.className = 'scan-note';
  }
  source.append(el('p',{className:'scan-caption'},[t(ctx.lang,doc.type === 'report' ? 'typeReport':'typePrescription'),
    doc.doctorName || doc.facility,ctx.activeMember.name].filter(Boolean).join(' · ')));
  const meta = editor.querySelector('.form-stack');
  const heading = el('b');
  const when = el('p',{className:'review-values'});
  const details = el('details',{className:'record-meta read-row'},el('summary',{},el('span',{className:'r-top'},heading),when,
    el('span',{className:'review-edit'},copy(ctx,'Edit','সম্পাদনা'))));
  const sync = () => {
    heading.textContent = meta.querySelector('input')?.value.trim() || title(doc);
    const shown = value => /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Intl.DateTimeFormat(ctx.lang === 'bn' ? 'bn-BD' : 'en-GB',
      {day:'numeric',month:'short',year:'numeric'}).format(new Date(value + 'T12:00:00')) : value;
    when.textContent = [...meta.querySelectorAll('input')].slice(1).map(f => shown(f.value.trim())).filter(Boolean).join(' · ') ||
      copy(ctx,'Add the date and source','তারিখ ও উৎস যোগ করুন');
  };
  meta.before(details);
  details.append(meta);
  details.open = !doc.title || !doc.documentDate;
  sync();
  details.addEventListener('input', sync);
  const warning = editor.querySelector('.notice-warn');
  warning.classList.add('gate');
  warning.prepend(template(design.shield, ctx));
  const actions = editor.lastElementChild;
  actions.classList.add('review-actions');
  actions.prepend(warning);
  actions.before(details);
  // A failed check names the problem above the button; open every card so the field can be found.
  const error = actions.querySelector('[role=alert]');
  if (error) new MutationObserver(() => {
    if (!error.hidden) editor.querySelectorAll('details').forEach(d => { d.open = true; });
  }).observe(error, {attributes:true, attributeFilter:['hidden']});
}

function success(root, ctx, doc, schedules) {
  const screen = root.closest('.screen');
  if (!screen || !root.isConnected) return false;
  const rx = !!schedules;
  const tick = el('div',{className:'tick','aria-hidden':'true'},icon('check'));
  const times = rx ? [...new Set(schedules.flatMap(s=>s.time.split(',').map(t=>t.trim())))].sort() : [];
  const shown = times.map(time=>timeLabel(time).join(' '));
  const list = shown.length > 1 ? shown.slice(0,-1).join(', ') + copy(ctx,' and ',' ও ') + shown.at(-1) : shown[0];
  const message = rx ? copy(ctx, ctx.activeMember.name + ' will be reminded at ' + list + ' — only for what you just confirmed.',
    ctx.activeMember.name + '-কে ' + list + '-এ মনে করিয়ে দেওয়া হবে — শুধু যাচাই করা ওষুধের জন্য।') :
    [ctx.activeMember.name, title(doc)].join(' · ');
  const done = el('div',{className:'success'},tick,
    el('h2',{tabindex:'-1'},rx ? copy(ctx,'Reminders are on','রিমাইন্ডার চালু হয়েছে') : copy(ctx,'Report confirmed','রিপোর্ট নিশ্চিত হয়েছে')),
    el('p',{},message),
    action(rx ? copy(ctx,"See today's medicine",'আজকের ওষুধ দেখুন') : copy(ctx,'See report','রিপোর্ট দেখুন'),
      ()=>replaceRoute(rx ? '/medicines' : '/reports/'+doc.id),'pill'),
    action(copy(ctx,'Check another photo','আরেকটি ছবি যাচাই করুন'),()=>screen.closest('.phone').querySelector('.plus').click()));
  screen.replaceChildren(done);
  screen.closest('.viewport').scrollTop = 0;
  done.querySelector('h2').focus({preventScroll:true});
  buzz([14,50,20]);
  // Reference: "Confirmed — reminders are on" with a See medicine action, after the server accepted it.
  if (rx) screen.closest('.phone')?.querySelector('.toast')?.notify(copy(ctx,'Confirmed — reminders are on','নিশ্চিত হয়েছে — রিমাইন্ডার চালু'),
    'info', {label: copy(ctx,'See medicine','ওষুধ দেখুন'), run: () => replaceRoute('/medicines')});
  api.listDocuments(ctx.activeMember.id).then(records=>{
    if (done.isConnected) badge(screen, records.filter(doc=>doc.status==='draft').length);
  }).catch(()=>{ /* The next visit to Reports refreshes the badge. */ });
  return true;
}

function screen(ctx, route) {
  if (route.name === 'dashboard') return home(ctx);
  if (route.name === 'medicines') {
    if (!route.query.manage) return medicines(ctx, route.query.take);
  }
  if (route.name === 'documents' && !route.query.library) return reports(ctx,'photos');
  if (route.name === 'timeline' && !route.query.trends) return reports(ctx,'timeline');
  return null;
}

// design.css wraps the prototype in @scope (Chromium 118+). On an older Android System WebView
// the whole block would be dropped, so load the same rules unscoped rather than lose the design.
if (!('CSSScopeRule' in window)) {
  fetch('/assets/design.css').then(response => response.text()).then(css => {
    const start = css.indexOf('{', css.indexOf('@scope')) + 1;
    const style = document.createElement('style');
    style.textContent = css.slice(start, css.lastIndexOf('}')).replaceAll(':scope', '.somoy-app');
    document.querySelector('link[href$="design.css"]')?.after(style);
  }).catch(() => { /* The shared stylesheet still applies. */ });
}

// Tell the Android shell which theme is showing, so the status and navigation bars match.
// Only inside the app's WebView: a desktop browser would show the prompt as a dialog.
if (location.origin === 'https://shomoy.tech' && / wv\)/.test(navigator.userAgent)) {
  let reported;
  const report = () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    if (theme !== reported) { reported = theme; window.prompt('somoy-bars', theme); }
  };
  report();
  new MutationObserver(report).observe(document.documentElement, {attributes:true, attributeFilter:['data-theme']});
}

// Called by MainActivity when a camera photo could not be read or made small enough to upload.
window.somoyAndroid.cameraFailed = () => showToast(document.documentElement.lang === 'bn'
  ? 'ছবিটি ব্যবহার করা গেল না। আবার তুলুন বা ফাইল বাছাই করুন।'
  : 'That photo could not be used. Take it again or choose a file.', 'error');

// Return false at the root so MainActivity exits. Welcome is Home before the first profile exists.
window.somoyAndroid.back = () => {
  const route = parseRoute();
  if (route.name === 'dashboard' || route.name === 'welcome' ||
      (route.name === 'home' && route.query.preview !== '1')) return false;
  replaceRoute(route.scope === 'workspace' ? paths.home : '/');
  return true;
};

window.somoyAndroid.ui = {screen,shell,welcome,review,reviewRow,success};
