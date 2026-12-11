/**
 * Welcome screen: asks whose health the account will track.
 */
import { el } from '../lib/utils.js';
import { t } from '../i18n/index.js';
import { navigate } from '../router.js';
import { icon, showToast } from '../components/ui.js';
import { SOMOY_API } from '../api/index.js';

const CHOICES = [
  { mode: 'self', iconName: 'account', title: 'careSelf', body: 'careSelfDesc' },
  { mode: 'family', iconName: 'family', title: 'careFamily', body: 'careFamilyDesc' },
  { mode: 'both', iconName: 'plusCircle', title: 'careBoth', body: 'careBothDesc' },
];

export function renderWelcomeScreen(ctx) {
  const { lang } = ctx;
  let busy = false;
  const errorBanner = el('p', { className: 'notice notice-alert', hidden: true, role: 'alert' });
  const buttons = [];

  async function choose(mode) {
    if (busy) return;
    busy = true;
    buttons.forEach(button => { button.disabled = true; });
    errorBanner.hidden = true;
    try {
      await SOMOY_API.setCareMode(mode);
      await ctx.refreshBootstrap();
      if (mode === 'family') navigate('/family?add=1');
      else {
        navigate('/dashboard');
        if (mode === 'both') showToast(t(lang, 'welcomeBothHint'));
      }
    } catch (error) {
      errorBanner.textContent = error.message;
      errorBanner.hidden = false;
      busy = false;
      buttons.forEach(button => { button.disabled = false; });
    }
  }

  for (const choice of CHOICES) {
    buttons.push(el('button', {
      type: 'button', className: 'sheet stack welcome-card', onClick: () => choose(choice.mode),
    },
    icon(choice.iconName),
    el('strong', {}, t(lang, choice.title)),
    el('span', { className: 'field-help' }, t(lang, choice.body))));
  }

  return el('div', { className: 'stack welcome-screen' },
    el('div', { className: 'page-header' },
      el('div', { className: 'page-header-copy' },
        el('h1', { className: 'page-title' }, t(lang, 'welcomeTitle')),
        el('p', { className: 'page-subtitle' }, t(lang, 'welcomeLead')))),
    errorBanner,
    el('div', { className: 'welcome-options' }, ...buttons));
}
