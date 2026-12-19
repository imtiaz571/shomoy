/**
 * Family Profiles and Sharing
 * Manage family profiles and read-only access.
 */

import { el, formatDateLocalized } from '../lib/utils.js';
import { getRelationshipDisplay, t } from '../i18n/index.js';
import { icon, openConfirmDialog, openModal, closeModal, showToast } from '../components/ui.js';
import { SOMOY_API } from '../api/index.js';
import { parseRoute } from '../router.js';

export function renderFamilyScreen(ctx) {
  const { lang, members, activeMember } = ctx;

  function openMemberFormModal(existing = null) {
    const isEdit = Boolean(existing);
    const nameInput = el('input', {
      id: 'mem-name',
      className: 'input',
      type: 'text',
      value: existing?.name || '',
      required: true,
    });
    const relInput = el('input', {
      id: 'mem-rel',
      className: 'input',
      type: 'text',
      value: existing?.relationship || '',
      placeholder: lang === 'bn' ? 'যেমন: বাবা, মা, দাদা, সন্তান' : 'e.g. Father, Mother, Spouse',
      required: true,
    });
    const dobInput = el('input', {
      id: 'mem-dob',
      className: 'input',
      type: 'date',
      value: existing?.dob || '',
    });
    const errText = el('span', { className: 'field-error', role: 'alert' });
    let busy = false;

    const saveBtn = el(
      'button',
      {
        type: 'button',
        className: 'btn btn-primary',
        onClick: async () => {
          if (busy) return;
          errText.textContent = '';
          if (!nameInput.value.trim() || !relInput.value.trim()) {
            errText.textContent = t(lang, 'valRequired');
            return;
          }
          busy = true;
          saveBtn.disabled = true;
          try {
            if (isEdit) {
              await SOMOY_API.updateMember(existing.id, {
                name: nameInput.value,
                relationship: relInput.value,
                dob: dobInput.value,
              });
            } else {
              await SOMOY_API.createMember({
                name: nameInput.value,
                relationship: relInput.value,
                dob: dobInput.value,
              });
            }
            closeModal();
            await ctx.refreshBootstrap();
            ctx.rerender();
          } catch (err) {
            errText.textContent = err.message;
          } finally {
            busy = false;
            saveBtn.disabled = false;
          }
        },
      },
      t(lang, 'actionConfirm')
    );

    openModal({
      title: t(lang, isEdit ? 'familyEditTitle' : 'familyCreateTitle'),
      content: el(
        'div',
        { className: 'form-stack' },
        el(
          'div',
          { className: 'field' },
          el('label', { className: 'field-label', for: 'mem-name' }, t(lang, 'familyNameLabel')),
          nameInput
        ),
        el(
          'div',
          { className: 'field' },
          el('label', { className: 'field-label', for: 'mem-rel' }, t(lang, 'familyRelLabel')),
          relInput
        ),
        el(
          'div',
          { className: 'field' },
          el('label', { className: 'field-label', for: 'mem-dob' }, t(lang, 'familyDobLabel')),
          dobInput
        ),
        errText
      ),
      footer: [
        el('button', { type: 'button', className: 'btn btn-secondary', onClick: closeModal }, t(lang, 'actionCancel')),
        saveBtn,
      ],
    });
  }

  function openShareModal(member) {
    const isOwner = member.role === 'owner';
    const accInput = el('input', {
      id: 'share-acc-id',
      className: 'input mono',
      type: 'text',
      placeholder: t(lang, 'shareAccountIdPlaceholder'),
      disabled: !isOwner,
    });
    const roleSelect = el(
      'select',
      { id: 'share-role', className: 'select', disabled: !isOwner },
      el('option', { value: 'viewer' }, t(lang, 'roleViewer'))
    );
    const errEl = el('span', { className: 'field-error', role: 'alert' });
    const listWrap = el('div', { className: 'row-list', style: 'border: 1px solid var(--border-subtle); border-radius: 6px;' });

    function renderAccessRows(list) {
      listWrap.innerHTML = '';
      for (const entry of list) {
        const isSelf = entry.accountId === ctx.session.account.id;
        listWrap.appendChild(
          el(
            'div',
            { className: 'list-row' },
            el(
              'div',
              { className: 'list-row-main' },
              el('strong', { style: 'font-size: 0.875rem;' }, entry.label),
              el('span', { className: 'meta-line mono' }, entry.accountId)
            ),
            el(
              'div',
              { className: 'list-row-actions' },
              el(
                'span',
                { className: `state-tag ${entry.role === 'owner' ? 'state-confirmed' : 'state-info'}` },
                t(lang, entry.role === 'owner' ? 'roleOwner' : 'roleViewer')
              ),
              isOwner && !isSelf
                ? el(
                    'button',
                    {
                      type: 'button',
                      className: 'btn btn-danger btn-sm',
                      onClick: async (event) => {
                        errEl.textContent = '';
                        const button = event.currentTarget;
                        button.disabled = true;
                        try {
                          const updated = await SOMOY_API.revokeMemberShare(member.id, entry.id);
                          renderAccessRows(updated);
                        } catch (error) {
                          errEl.textContent = error.message;
                          button.disabled = false;
                        }
                      },
                    },
                    t(lang, 'shareRevokeBtn')
                  )
                : null
            )
          )
        );
      }
    }

    const grantBtn = el(
      'button',
      {
        type: 'button',
        className: 'btn btn-primary btn-sm',
        disabled: !isOwner,
        onClick: async () => {
          errEl.textContent = '';
          if (!accInput.value.trim()) {
            errEl.textContent = t(lang, 'valRequired');
            accInput.focus();
            return;
          }
          grantBtn.disabled = true;
          try {
            const updated = await SOMOY_API.addMemberShare(member.id, {
              accountId: accInput.value.trim(),
              role: roleSelect.value,
            });
            accInput.value = '';
            renderAccessRows(updated);
            showToast(lang === 'bn' ? 'শুধু দেখার অনুমতি দেওয়া হয়েছে।' : 'Read-only access granted.');
          } catch (err) {
            errEl.textContent = err.message;
          } finally {
            grantBtn.disabled = false;
          }
        },
      },
      t(lang, 'shareGrantBtn')
    );

    if (isOwner) {
      listWrap.appendChild(el('p', { className: 'field-help', role: 'status' }, t(lang, 'loadingText')));
      grantBtn.disabled = true;
      SOMOY_API.getMemberAccess(member.id).then(renderAccessRows).catch(error => {
        listWrap.replaceChildren(el('p', { className: 'field-error', role: 'alert' }, error.message));
      }).finally(() => { grantBtn.disabled = false; });
    }
    openModal({
      title: t(lang, 'shareDialogTitle', { name: member.name }),
      content: [
        el('div', { className: 'notice notice-info' }, el('p', {}, t(lang, 'liveSharing'))),
        isOwner
          ? el(
              'div',
              { className: 'form-stack' },
              el(
                'div',
                { className: 'form-grid' },
                el(
                  'div',
                  { className: 'field' },
                  el('label', { className: 'field-label', for: 'share-acc-id' }, t(lang, 'shareAccountIdLabel')),
                  accInput
                ),
                el(
                  'div',
                  { className: 'field' },
                  el('label', { className: 'field-label', for: 'share-role' }, t(lang, 'shareRoleLabel')),
                  roleSelect
                )
              ),
              errEl,
              el('div', {}, grantBtn)
            )
          : null,
        el('h3', { className: 'section-title', style: 'font-size: 0.95rem;' }, t(lang, 'shareAccessList')),
        listWrap,
      ],
      footer: [
        el('button', { type: 'button', className: 'btn btn-secondary', onClick: closeModal }, t(lang, 'actionClose')),
      ],
    });
  }

  const list = el('div', { className: 'sheet sheet-flush' });
  const ownersCount = members.filter((m) => m.role === 'owner').length;

  for (const member of members) {
    const isActive = member.id === activeMember?.id;
    const isOwner = member.role === 'owner';
    const relText = getRelationshipDisplay(lang, member.relationship);

    list.appendChild(
      el(
        'div',
        { className: 'list-row' },
        el(
          'div',
          { className: 'list-row-main' },
          el(
            'div',
            { className: 'toolbar-group' },
            el('strong', { className: 'list-row-title' }, member.name),
            member.is_self ? el('span', { className: 'state-tag state-info' }, t(lang, 'memberMeBadge')) : null,
            isActive ? el('span', { className: 'state-tag state-confirmed' }, t(lang, 'familyActiveBadge')) : null,
            el(
              'span',
              { className: `state-tag ${isOwner ? 'state-neutral' : 'state-info'}` },
              t(lang, isOwner ? 'roleOwner' : 'roleViewer')
            )
          ),
          el(
            'div',
            { className: 'meta-line' },
            el('span', {}, relText),
            member.dob ? el('span', { className: 'meta-sep' }, '·') : null,
            member.dob ? el('span', { className: 'mono' }, formatDateLocalized(member.dob, lang)) : null,
            member.sharedByAccountId ? el('span', { className: 'meta-sep' }, '·') : null,
            member.sharedByAccountId ? el('span', { className: 'mono' }, member.sharedByAccountId) : null
          )
        ),
        el(
          'div',
          { className: 'list-row-actions' },
          !isActive
            ? el(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-primary btn-sm',
                  onClick: () => ctx.setActiveMember(member.id),
                },
                t(lang, 'familySwitchBtn')
              )
            : null,
          isOwner && el(
            'button',
            {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              onClick: () => openShareModal(member),
            },
            icon('share', 'icon-sm'),
            t(lang, 'familyShareBtn')
          ),
          isOwner
            ? el(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-secondary btn-sm',
                  'aria-label': `${t(lang, 'actionEdit')} ${member.name}`,
                  onClick: () => openMemberFormModal(member),
                },
                t(lang, 'actionEdit')
              )
            : null,
          isOwner && !member.is_self
            ? el(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-danger btn-sm',
                  disabled: ownersCount <= 1,
                  'aria-label': `${t(lang, 'actionDelete')} ${member.name}`,
                  onClick: () => {
                    openConfirmDialog({
                      title: t(lang, 'familyDeleteConfirmTitle'),
                      body: t(lang, 'familyDeleteConfirmBody', { name: member.name }),
                      confirmLabel: t(lang, 'actionDelete'),
                      cancelLabel: t(lang, 'actionCancel'),
                      danger: true,
                      onConfirm: async () => {
                        await SOMOY_API.deleteMember(member.id);
                        await ctx.refreshBootstrap();
                        ctx.rerender();
                      },
                    });
                  },
                },
                t(lang, 'actionDelete')
              )
            : null
        )
      )
    );
  }

  if (parseRoute().query.add === '1') {
    // Drop the flag so later re-renders do not reopen the form.
    window.history.replaceState(null, '', '/family');
    window.setTimeout(() => openMemberFormModal(null), 0);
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
        el('h1', { className: 'page-title' }, t(lang, 'familyTitle')),
        el('p', { className: 'page-subtitle' }, t(lang, 'familySubtitle'))
      ),
      el(
        'div',
        { className: 'page-actions' },
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-primary',
            onClick: () => openMemberFormModal(null),
          },
          icon('plus', 'icon-sm'),
          t(lang, 'familyAddBtn')
        )
      )
    ),
    el('div', { className: 'notice notice-info' }, el('p', {}, t(lang, 'shareReadOnlyTip'))),
    list
  );
}
