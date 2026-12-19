import { el } from '../lib/utils.js';
import { t } from '../i18n/index.js';
import { navigate, routeHref } from '../router.js';
import { icon, showToast } from '../components/ui.js';
import { SOMOY_API } from '../api/index.js';

function passwordControl(input, lang) {
  const label = () => input.type === 'password'
    ? (lang === 'bn' ? 'দেখান' : 'Show') : (lang === 'bn' ? 'লুকান' : 'Hide');
  const toggle = el('button', {
    type: 'button', className: 'password-toggle', 'aria-controls': input.id,
    onClick: () => {
      input.type = input.type === 'password' ? 'text' : 'password';
      toggle.textContent = label();
    },
  }, label());
  return el('div', { className: 'password-control' }, input, toggle);
}

export function renderAuthPage(ctx) {
  const { lang } = ctx;
  let busy = false;
  let linking = false;
  if (!window.somoyAndroid) SOMOY_API.prepareGoogleSignIn().catch(() => {});

  const emailInput = el('input', {
    id: 'auth-email', type: 'email', className: 'input', autocomplete: 'username', required: true,
  });
  const passwordInput = el('input', {
    id: 'auth-password', type: 'password', className: 'input', autocomplete: 'current-password', required: true,
  });
  const emailField = el('div', { className: 'field' },
    el('label', { className: 'field-label', for: emailInput.id }, t(lang, 'authEmailLabel')), emailInput);
  const passwordLabel = el('label', { className: 'field-label', for: passwordInput.id }, t(lang, 'authPasswordLabel'));
  const errorBanner = el('p', { className: 'notice notice-alert', hidden: true, role: 'alert' });
  const status = el('p', { className: 'field-help', hidden: true, role: 'status' }, t(lang, 'authSigningIn'));
  const submit = el('button', { type: 'submit', className: 'btn btn-primary' }, t(lang, 'navSignIn'));
  const google = el('button', {
    type: 'button', className: 'btn btn-secondary auth-google',
    onClick: () => authenticate(() => SOMOY_API.signInWithGoogle()),
  }, t(lang, 'authGoogle'));
  const separator = el('p', { className: 'auth-separator' }, t(lang, 'authOr'));
  const cancel = el('button', {
    type: 'button', className: 'btn btn-ghost', hidden: true,
    onClick: () => {
      SOMOY_API.cancelAccountLink();
      setLinking(false);
      errorBanner.hidden = true;
      emailInput.focus();
    },
  }, t(lang, 'actionCancel'));

  function setLinking(active) {
    linking = active;
    emailField.hidden = google.hidden = separator.hidden = active;
    cancel.hidden = !active;
    emailInput.disabled = active;
    passwordInput.value = '';
    passwordInput.type = 'password';
    passwordInput.nextElementSibling.textContent = lang === 'bn' ? 'দেখান' : 'Show';
    passwordLabel.textContent = t(lang, active ? 'authPreviousPassword' : 'authPasswordLabel');
    submit.textContent = t(lang, active ? 'authLinkAccount' : 'navSignIn');
  }

  async function authenticate(operation) {
    if (busy) return;
    busy = submit.disabled = google.disabled = cancel.disabled = true;
    status.hidden = false;
    errorBanner.hidden = true;
    try {
      await operation();
      passwordInput.value = '';
      await ctx.finishSignIn();
    } catch (error) {
      if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') return;
      if (error.code === 'previous_password_required') {
        setLinking(true);
        passwordInput.focus();
      } else if (linking) {
        setLinking(false);
      }
      const keys = {
        previous_password_required: 'authLinkNotice',
        'auth/popup-blocked': 'authPopupBlocked',
        'auth/unauthorized-domain': 'authDomainError',
        'auth/account-exists-with-different-credential': 'authOtherProvider',
      };
      const key = keys[error.code];
      errorBanner.textContent = key ? t(lang, key) : error.status === 403 ? t(lang, 'authVerifyEmail')
        : error instanceof TypeError ? t(lang, 'authNetworkError') : error.message;
      errorBanner.hidden = false;
    } finally {
      busy = submit.disabled = google.disabled = cancel.disabled = false;
      status.hidden = true;
    }
  }

  const form = el('form', {
    className: 'form-stack',
    onSubmit: event => {
      event.preventDefault();
      if (linking) return authenticate(() => SOMOY_API.linkPreviousAccount(passwordInput.value));
      return authenticate(() => SOMOY_API.signIn({ email: emailInput.value, password: passwordInput.value }));
    },
  },
  emailField,
  el('div', { className: 'field' }, passwordLabel, passwordControl(passwordInput, lang)),
  errorBanner, status, submit, cancel, separator, google);

  return el('div', { className: 'public-container' },
    el('section', { className: 'auth-container', 'aria-labelledby': 'auth-title' },
      el('div', { className: 'sheet auth-card stack' },
        el('h1', { id: 'auth-title', className: 'page-title' }, t(lang, 'navSignIn')), form,
        el('a', { className: 'btn btn-ghost', href: routeHref('/register') }, t(lang, 'authNoAccount')))));
}

export function renderRegisterPage(ctx) {
  const { lang } = ctx;
  let busy = false;
  let careMode = 'self';
  if (!window.somoyAndroid) SOMOY_API.prepareGoogleSignIn().catch(() => {});

  const field = (id, label, type, autocomplete, extra = {}) => {
    const input = el('input', { id, type, className: 'input', autocomplete, required: true, ...extra });
    return [input, el('div', { className: 'field' }, el('label', { className: 'field-label', for: id }, label), type === 'password' ? passwordControl(input, lang) : input)];
  };
  const [nameInput, nameField] = field('reg-name', t(lang, 'authNameLabel'), 'text', 'name');
  const [emailInput, emailField] = field('reg-email', t(lang, 'authEmailLabel'), 'email', 'email');
  const [passwordInput, passwordField] = field('reg-password', t(lang, 'authPasswordLabel'), 'password', 'new-password', { minLength: 6 });
  const [confirmInput, confirmField] = field('reg-confirm', t(lang, 'authConfirmPasswordLabel'), 'password', 'new-password', { minLength: 6 });

  const errorBanner = el('p', { className: 'notice notice-alert', hidden: true, role: 'alert' });
  const status = el('p', { className: 'field-help', hidden: true, role: 'status' }, t(lang, 'authRegistering'));
  const submit = el('button', { type: 'submit', className: 'btn btn-primary' }, t(lang, 'authRegisterTitle'));
  const google = el('button', {
    type: 'button', className: 'btn btn-secondary auth-google',
    onClick: () => googleSignIn(),
  }, t(lang, 'authGoogle'));

  const hint = el('span', { id: 'password-hint', className: 'field-help' }, t(lang, 'authPasswordShort'));
  passwordInput.setAttribute('aria-describedby', hint.id);
  passwordField.append(hint);
  function validatePasswords() {
    const short = passwordInput.value.length > 0 && passwordInput.value.length < 6;
    const mismatch = confirmInput.value !== '' && confirmInput.value !== passwordInput.value;
    passwordInput.setAttribute('aria-invalid', String(short));
    hint.classList.toggle('field-error', short);
    confirmInput.setCustomValidity(mismatch ? t(lang, 'authPasswordMismatch') : '');
    confirmInput.setAttribute('aria-invalid', String(mismatch));
    mismatchMessage.hidden = !mismatch;
  }
  const mismatchMessage = el('span', { id: 'password-error', className: 'field-error', hidden: true, role: 'alert' },
    t(lang, 'authPasswordMismatch'));
  confirmInput.setAttribute('aria-describedby', mismatchMessage.id);
  confirmField.append(mismatchMessage);
  for (const input of [passwordInput, confirmInput]) input.addEventListener('input', validatePasswords);

  const choices = [['self', 'careSelf'], ['family', 'careFamily'], ['both', 'careBoth']].map(([mode, key]) => {
    const radio = el('input', {
      type: 'radio', name: 'reg-care-mode', value: mode, checked: mode === careMode,
      onChange: () => { careMode = mode; },
    });
    return el('label', { className: 'welcome-choice' }, radio, el('span', {}, t(lang, key)));
  });
  const careGroup = el('fieldset', { className: 'field welcome-choices' },
    el('legend', { className: 'field-label' }, t(lang, 'authCareLegend')), ...choices);

  const card = el('div', { className: 'sheet auth-card stack' });

  async function googleSignIn() {
    if (busy) return;
    busy = submit.disabled = google.disabled = true;
    errorBanner.hidden = true;
    try {
      await SOMOY_API.signInWithGoogle();
      await ctx.finishSignIn();
    } catch (error) {
      if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') return;
      const keys = {
        'auth/popup-blocked': 'authPopupBlocked',
        'auth/unauthorized-domain': 'authDomainError',
        'auth/account-exists-with-different-credential': 'authOtherProvider',
      };
      errorBanner.textContent = keys[error.code] ? t(lang, keys[error.code])
        : error instanceof TypeError ? t(lang, 'authNetworkError') : error.message;
      errorBanner.hidden = false;
    } finally {
      busy = submit.disabled = google.disabled = false;
    }
  }

  async function register(event) {
    event.preventDefault();
    if (busy) return;
    errorBanner.hidden = true;
    const problem = passwordInput.value.length < 6 ? 'authPasswordShort'
      : passwordInput.value !== confirmInput.value ? 'authPasswordMismatch' : '';
    if (problem) {
      errorBanner.textContent = t(lang, problem);
      errorBanner.hidden = false;
      return;
    }
    busy = submit.disabled = google.disabled = true;
    status.hidden = false;
    try {
      await SOMOY_API.signUp({
        name: nameInput.value, email: emailInput.value, password: passwordInput.value, careMode,
      });
      card.replaceChildren(
        el('h1', { id: 'auth-title', className: 'page-title' }, t(lang, 'authRegisterSentTitle')),
        el('p', { className: 'notice notice-info', role: 'status' }, t(lang, 'authRegisterSent', { email: emailInput.value.trim() })),
        el('a', { className: 'btn btn-primary', href: routeHref('/sign-in') }, t(lang, 'authGoToSignIn')));
    } catch (error) {
      errorBanner.textContent = error instanceof TypeError ? t(lang, 'authNetworkError') : error.message;
      errorBanner.hidden = false;
    } finally {
      busy = submit.disabled = google.disabled = false;
      status.hidden = true;
    }
  }

  card.append(
    el('h1', { id: 'auth-title', className: 'page-title' }, t(lang, 'authRegisterTitle')),
    el('form', { className: 'form-stack', onSubmit: register },
      google, el('p', { className: 'auth-separator' }, t(lang, 'authOr')),
      nameField, emailField, passwordField, confirmField, careGroup, errorBanner, status, submit),
    el('a', { className: 'btn btn-ghost', href: routeHref('/sign-in') }, t(lang, 'authHaveAccount')));

  return el('div', { className: 'public-container' },
    el('section', { className: 'auth-container', 'aria-labelledby': 'auth-title' }, card));
}


export function renderAccountScreen(ctx) {
  const { lang, theme, session } = ctx;
  const account = session.account;

  const accountCode = el('code', { className: 'mono account-code' }, account.id);

  async function handleCopyId() {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(account.id);
        showToast(t(lang, 'copiedToast'));
        return;
      }
    } catch { /* A WebView may block clipboard access. */ }
    const range = document.createRange();
    range.selectNodeContents(accountCode);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    showToast(lang === 'bn' ? 'আইডি চেপে ধরে কপি করুন।' : 'Press and hold the ID to copy it.');
  }

  return el(
    'div',
    { className: 'stack' },
    el(
      'div',
      { className: 'page-header' },
      el(
        'div',
        { className: 'page-header-copy' },
        el('h1', { className: 'page-title' }, t(lang, 'accountTitle'))
      ),
      el('a', { className: 'btn btn-secondary btn-sm', href: routeHref('/?preview=1') }, t(lang, 'navPublicSite'))
    ),
    el(
      'section',
      { className: 'sheet stack' },
      el(
        'div',
        { className: 'section-header', style: 'margin-bottom: 0;' },
        el('h2', { className: 'section-title' }, t(lang, 'liveAccountProfile'))
      ),
      el(
        'div',
        { className: 'form-grid' },
        el(
          'div',
          { className: 'field' },
          el('span', { className: 'field-label' }, t(lang, 'authNameLabel')),
          el('strong', {}, lang === 'bn' ? account.nameBn || account.name : account.name)
        ),
        el(
          'div',
          { className: 'field' },
          el('span', { className: 'field-label' }, t(lang, 'authEmailLabel')),
          el('span', { className: 'mono' }, account.email)
        )
      ),
      el(
        'div',
        { className: 'field' },
        el('span', { className: 'field-label' }, t(lang, 'accountIdLabel')),
        el(
          'div',
          { className: 'toolbar-group' },
          accountCode,
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              onClick: handleCopyId,
            },
            icon('copy', 'icon-sm'),
            t(lang, 'actionCopy')
          )
        )
      )
    ),
    el(
      'section',
      { className: 'sheet stack' },
      el('h2', { className: 'section-title' }, t(lang, 'accountPrefsHeading')),
      el(
        'div',
        { className: 'form-grid' },
        el(
          'div',
          { className: 'field' },
          el('span', { className: 'field-label' }, t(lang, 'accountLangLabel')),
          el(
            'div',
            { className: 'segmented', role: 'group', 'aria-label': t(lang, 'accountLangLabel') },
            el(
              'button',
              {
                type: 'button',
                className: `segmented-btn ${lang === 'bn' ? 'is-active' : ''}`,
                onClick: () => ctx.setLang('bn'),
              },
              'বাংলা'
            ),
            el(
              'button',
              {
                type: 'button',
                className: `segmented-btn ${lang === 'en' ? 'is-active' : ''}`,
                onClick: () => ctx.setLang('en'),
              },
              'English'
            )
          )
        ),
        el(
          'div',
          { className: 'field' },
          el('span', { className: 'field-label' }, t(lang, 'accountThemeLabel')),
          el(
            'div',
            { className: 'segmented', role: 'group', 'aria-label': t(lang, 'accountThemeLabel') },
            el(
              'button',
              {
                type: 'button',
                className: `segmented-btn ${theme === 'light' ? 'is-active' : ''}`,
                onClick: () => ctx.setTheme('light'),
              },
              t(lang, 'themeToLight')
            ),
            el(
              'button',
              {
                type: 'button',
                className: `segmented-btn ${theme === 'dark' ? 'is-active' : ''}`,
                onClick: () => ctx.setTheme('dark'),
              },
              t(lang, 'themeToDark')
            )
          )
        )
      )
    ),
    renderSelfSection(ctx),
    el(
      'section',
      { className: 'sheet stack' },
      el('h2', { className: 'section-title' }, t(lang, 'accountSessionHeading')),
      el(
        'div',
        { className: 'toolbar-group' },
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-secondary',
            onClick: async () => {
              const revoked = await SOMOY_API.signOut();
              if (!revoked) showToast(lang === 'bn' ? 'এই ডিভাইস থেকে সাইন আউট হয়েছে। সার্ভারে সেশন ও রিমাইন্ডার বন্ধ হয়েছে কি না যাচাই করা যায়নি।'
                : 'Signed out here. Could not confirm server sign-out or reminder cleanup.', 'error');
              await ctx.refreshBootstrap();
              navigate('/');
            },
          },
          t(lang, 'accountSignOut')
        )
      )
    )
  );
}

function renderSelfSection(ctx) {
  const { lang, members } = ctx;
  const self = members.find(member => member.is_self);
  const body = [];
  if (self) {
    body.push(el('p', { className: 'field-help' }, t(lang, 'accountSelfActive')));
  } else {
    const add = el('button', {
      type: 'button', className: 'btn btn-primary',
      onClick: async () => {
        add.disabled = true;
        try {
          await SOMOY_API.setCareMode('both');
          await ctx.refreshBootstrap();
          const mine = ctx.members.find(member => member.is_self);
          if (mine) await ctx.setActiveMember(mine.id);
          else ctx.rerender();
          showToast(t(lang, 'accountSelfAdded'));
        } catch (error) {
          showToast(error.message, 'error');
          add.disabled = false;
        }
      },
    }, t(lang, 'accountSelfAddBtn'));
    body.push(el('p', { className: 'field-help' }, t(lang, 'accountSelfAddBody')), el('div', {}, add));
  }
  return el('section', { className: 'sheet stack' },
    el('h2', { className: 'section-title' }, t(lang, 'accountSelfHeading')), ...body);
}
