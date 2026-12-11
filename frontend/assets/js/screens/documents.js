/**
 * Documents Screen
 * Searchable, filterable, sortable list of the active member's reports and prescriptions.
 * Drafts open in Review screen; confirmed records open in Detail screen.
 */

import { el, formatDateLocalized } from '../lib/utils.js';
import { t } from '../i18n/index.js';
import { navigate, routeHref } from '../router.js';
import { closeModal, icon, openConfirmDialog, openModal, renderLoadingState, showToast } from '../components/ui.js';
import { filterDocuments } from '../api/documents.js';
import { SOMOY_API } from '../api/index.js';

/**
 * Asks before permanently deleting a report or prescription, then calls onDeleted.
 * Shared by the documents list and both detail screens.
 */
export function confirmDocumentDelete(lang, memberId, doc, onDeleted) {
  const title = doc.title || t(lang, doc.type === 'report' ? 'typeReport' : 'typePrescription');
  openConfirmDialog({
    title: t(lang, 'docDeleteConfirmTitle'),
    body: t(lang, doc.type === 'prescription' ? 'docDeleteConfirmBodyRx' : 'docDeleteConfirmBody', { title }),
    confirmLabel: t(lang, 'docDeleteAction'),
    cancelLabel: t(lang, 'actionCancel'),
    danger: true,
    onConfirm: async () => {
      try {
        await SOMOY_API.deleteDocument(memberId, doc.id);
      } catch (error) {
        showToast(error?.message || t(lang, 'docDeleteFailed'), 'error');
        return;
      }
      showToast(t(lang, 'docDeleted'));
      onDeleted();
    },
  });
}

export function deleteDocumentButton(lang, memberId, doc, onDeleted) {
  return el(
    'button',
    {
      type: 'button',
      className: 'btn btn-danger btn-sm',
      'aria-label': `${t(lang, 'docDeleteAction')} ${doc.title || ''}`.trim(),
      onClick: () => confirmDocumentDelete(lang, memberId, doc, onDeleted),
    },
    icon('trash', 'icon-sm'),
    t(lang, 'docDeleteAction')
  );
}

export function openRenameDialog(lang, memberId, doc, onRenamed) {
  const input = el('input', {
    id: 'doc-rename-input', className: 'input', type: 'text', maxlength: '255', required: true,
    value: doc.title || '', autocomplete: 'off',
  });
  const error = el('span', { className: 'field-error', role: 'alert' });
  const save = el('button', { type: 'submit', form: 'doc-rename-form', className: 'btn btn-primary' }, t(lang, 'docRenameSave'));
  const form = el(
    'form',
    {
      id: 'doc-rename-form',
      className: 'field',
      onSubmit: async (event) => {
        event.preventDefault();
        const name = input.value.trim();
        error.textContent = '';
        if (!name) {
          error.textContent = t(lang, 'docRenameEmpty');
          return;
        }
        if (name === doc.title) {
          closeModal();
          return;
        }
        save.disabled = true;
        try {
          const saved = await SOMOY_API.renameDocument(memberId, doc.id, name);
          closeModal();
          showToast(t(lang, 'docRenamed'));
          onRenamed(saved);
        } catch (err) {
          error.textContent = err?.message || t(lang, 'docRenameFailed');
        } finally {
          save.disabled = false;
        }
      },
    },
    el('label', { className: 'field-label', for: 'doc-rename-input' }, t(lang, 'docRenameLabel')),
    input,
    error
  );
  openModal({
    title: t(lang, 'docRenameTitle'),
    content: form,
    footer: [
      el('button', { type: 'button', className: 'btn btn-secondary', onClick: () => closeModal() }, t(lang, 'actionCancel')),
      save,
    ],
  });
  input.focus();
  input.select();
}

export function renameDocumentButton(lang, memberId, doc, onRenamed) {
  return el(
    'button',
    {
      type: 'button',
      className: 'btn btn-secondary btn-sm',
      'aria-label': `${t(lang, 'docRenameAction')} ${doc.title || ''}`.trim(),
      onClick: () => openRenameDialog(lang, memberId, doc, onRenamed),
    },
    icon('pencil', 'icon-sm'),
    t(lang, 'docRenameAction')
  );
}

export function openDocumentActions(lang, memberId, doc, { onRenamed, onDeleted }) {
  openModal({
    title: doc.title,
    content: el(
      'div',
      { className: 'doc-action-list' },
      el(
        'button',
        { type: 'button', className: 'btn btn-secondary', onClick: () => openRenameDialog(lang, memberId, doc, onRenamed) },
        icon('pencil', 'icon-sm'),
        t(lang, 'docRenameAction')
      ),
      el(
        'button',
        { type: 'button', className: 'btn btn-danger', onClick: () => confirmDocumentDelete(lang, memberId, doc, onDeleted) },
        icon('trash', 'icon-sm'),
        t(lang, 'docDeleteAction')
      )
    ),
  });
}

function documentTarget(doc) {
  const base = doc.type === 'report' ? '/reports' : '/prescriptions';
  return doc.status === 'draft' ? `${base}/${doc.id}/review` : `${base}/${doc.id}`;
}

export function renderDocumentHero(lang, memberId, doc, preview) {
  if (preview?.mimeType?.startsWith('image/')) {
    return el(
      'figure',
      { className: 'doc-hero' },
      el(
        'a',
        {
          className: 'doc-hero-link', href: preview.url, target: '_blank', rel: 'noopener',
          'aria-label': t(lang, 'docHeroOpenFull'),
        },
        el('img', { className: 'doc-hero-img', src: preview.url, alt: doc.title || '' })
      )
    );
  }
  if (!doc.hasThumbnail && !preview) return null;
  const img = el('img', { className: 'doc-hero-img', alt: doc.title || '', hidden: true });
  const figure = el(
    'figure',
    { className: 'doc-hero is-pdf' },
    img,
    preview
      ? el(
          'a',
          { className: 'btn btn-secondary btn-sm doc-hero-action', href: preview.url, target: '_blank', rel: 'noopener' },
          icon('documents', 'icon-sm'),
          t(lang, 'docHeroOpenPdf')
        )
      : null
  );
  if (doc.hasThumbnail) {
    SOMOY_API.getThumbnailUrl(memberId, doc.id).then((url) => {
      if (url) {
        img.src = url;
        img.hidden = false;
      } else if (!preview) {
        figure.remove();
      }
    });
  } else if (!preview) {
    return null;
  }
  return figure;
}

const clampRatio = (value) => Math.min(2, Math.max(0.5, value));

function formatMonthLabel(key, lang) {
  const [year, month] = key.split('-').map(Number);
  if (!year || !month) return key;
  return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', {
    month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, 15)));
}

export function renderDocumentsScreen(ctx) {
  const { lang, activeMember } = ctx;
  const isReadOnly = activeMember?.role !== 'owner';

  const filters = {
    query: '',
    type: 'all',
    status: 'all',
    sort: 'newest',
  };

  const listWrap = el('div', {}, renderLoadingState(lang));
  let records = null;
  let observer = null;

  const searchInput = el('input', {
    type: 'search',
    className: 'input',
    placeholder: t(lang, 'docsSearchPlaceholder'),
    'aria-label': t(lang, 'docsSearchPlaceholder'),
    onInput: (e) => {
      filters.query = /** @type {HTMLInputElement} */ (e.target).value;
      renderDocuments();
    },
  });

  const typeSelect = el(
    'select',
    {
      className: 'select',
      'aria-label': t(lang, 'docsFilterAll'),
      style: 'width: auto;',
      onChange: (e) => {
        filters.type = /** @type {HTMLSelectElement} */ (e.target).value;
        renderDocuments();
      },
    },
    el('option', { value: 'all' }, t(lang, 'docsFilterAll')),
    el('option', { value: 'report' }, t(lang, 'docsFilterReport')),
    el('option', { value: 'prescription' }, t(lang, 'docsFilterPrescription'))
  );

  const statusSelect = el(
    'select',
    {
      className: 'select',
      'aria-label': t(lang, 'docsStatusAll'),
      style: 'width: auto;',
      onChange: (e) => {
        filters.status = /** @type {HTMLSelectElement} */ (e.target).value;
        renderDocuments();
      },
    },
    el('option', { value: 'all' }, t(lang, 'docsStatusAll')),
    el('option', { value: 'draft' }, t(lang, 'docsStatusDraft')),
    el('option', { value: 'confirmed' }, t(lang, 'docsStatusConfirmed'))
  );

  const sortSelect = el(
    'select',
    {
      className: 'select',
      'aria-label': t(lang, 'docsSortNewest'),
      style: 'width: auto;',
      onChange: (e) => {
        filters.sort = /** @type {HTMLSelectElement} */ (e.target).value;
        renderDocuments();
      },
    },
    el('option', { value: 'newest' }, t(lang, 'docsSortNewest')),
    el('option', { value: 'oldest' }, t(lang, 'docsSortOldest'))
  );

  async function loadDocs() {
    try {
      records = await SOMOY_API.listDocuments(activeMember.id);
      renderDocuments();
    } catch (error) {
      listWrap.replaceChildren(el('p', { className: 'notice notice-alert', role: 'alert' }, error.message));
    }
  }

  function renderDocuments() {
    if (!records) return;
    observer?.disconnect();
    const docs = filterDocuments(records, filters);
    listWrap.innerHTML = '';

    if (docs.length === 0) {
      listWrap.appendChild(
        el(
          'div',
          { className: 'empty-state' },
          el('h2', {}, t(lang, 'docsEmptyTitle')),
          el('p', {}, t(lang, 'docsEmptyDesc')),
          el(
            'div',
            { className: 'empty-actions' },
            el(
              'button',
              {
                type: 'button',
                className: 'btn btn-primary',
                disabled: isReadOnly,
                onClick: () => navigate('/reports/upload'),
              },
              icon('upload', 'icon-sm'),
              t(lang, 'actionAddReport')
            ),
            el(
              'button',
              {
                type: 'button',
                className: 'btn btn-secondary',
                disabled: isReadOnly,
                onClick: () => navigate('/prescriptions/upload'),
              },
              icon('plus', 'icon-sm'),
              t(lang, 'actionAddPrescription')
            )
          )
        )
      );
      return;
    }

    observer = typeof IntersectionObserver === 'function'
      ? new IntersectionObserver(
          (entries) => {
            if (!listWrap.isConnected) {
              observer.disconnect();
              return;
            }
            for (const entry of entries) {
              if (!entry.isIntersecting) continue;
              observer.unobserve(entry.target);
              entry.target.__loadThumb?.();
            }
          },
          { rootMargin: '300px' }
        )
      : null;

    const renderTile = (doc) => {
      const typeLabel = t(lang, doc.type === 'report' ? 'docBadgeReport' : 'docBadgePrescription');
      const date = formatDateLocalized(doc.documentDate, lang);
      const title = doc.title || typeLabel;
      const isDraft = doc.status === 'draft';
      const ratio = clampRatio(doc.thumbnailSize ? doc.thumbnailSize[0] / doc.thumbnailSize[1] : 0.75);
      const img = el('img', { className: 'doc-tile-img', alt: title, decoding: 'async', hidden: true });
      const tile = el(
        'div',
        { className: `doc-tile${isDraft ? ' is-draft' : ''}`, role: 'listitem', style: `--ar:${ratio}` },
        el(
          'a',
          {
            className: 'doc-tile-link',
            href: routeHref(documentTarget(doc)),
            'aria-label': [title, typeLabel, date, isDraft ? t(lang, 'statusDraft') : null].filter(Boolean).join(', '),
          },
          el('span', { className: 'doc-tile-sizer', 'aria-hidden': 'true' }),
          img,
          el(
            'span',
            { className: 'doc-tile-placeholder', 'aria-hidden': 'true' },
            icon('documents'),
            el('span', { className: 'doc-tile-ext' }, doc.contentType === 'application/pdf' ? 'PDF' : t(lang, 'docNoPreview'))
          ),
          el(
            'span',
            { className: 'doc-tile-badges', 'aria-hidden': 'true' },
            el('span', { className: 'doc-badge' }, typeLabel),
            isDraft ? el('span', { className: 'doc-badge doc-badge-draft' }, t(lang, 'statusDraft')) : null
          ),
          el(
            'span',
            { className: 'doc-tile-caption', 'aria-hidden': 'true' },
            el('span', { className: 'doc-tile-title' }, title),
            el('span', { className: 'doc-tile-date' }, date)
          )
        ),
        isReadOnly
          ? null
          : el(
              'button',
              {
                type: 'button',
                className: 'doc-tile-menu',
                'aria-haspopup': 'dialog',
                'aria-label': t(lang, 'docActionsLabel', { title }),
                onClick: () =>
                  openDocumentActions(lang, activeMember.id, doc, {
                    onRenamed: (name) => {
                      records = records.map((record) =>
                        record.id === doc.id ? { ...record, title: name, sourceFileName: name } : record
                      );
                      renderDocuments();
                    },
                    onDeleted: () => {
                      records = records.filter((record) => record.id !== doc.id);
                      renderDocuments();
                    },
                  }),
              },
              icon('moreHorizontal', 'icon-sm')
            )
      );
      if (doc.hasThumbnail) {
        tile.__loadThumb = () =>
          SOMOY_API.getThumbnailUrl(activeMember.id, doc.id).then((url) => {
            if (!url || !img.isConnected) return;
            img.onload = () => {
              img.hidden = false;
              tile.classList.add('has-image');
              if (!doc.thumbnailSize && img.naturalWidth && img.naturalHeight) {
                tile.style.setProperty('--ar', String(clampRatio(img.naturalWidth / img.naturalHeight)));
              }
            };
            img.src = url;
          });
        if (observer) observer.observe(tile);
        else tile.__loadThumb();
      }
      return tile;
    };

    let group = null;
    let groupKey = null;
    let gallery = null;
    for (const doc of docs) {
      const key = (doc.documentDate || '').slice(0, 7);
      if (!group || key !== groupKey) {
        groupKey = key;
        gallery = el('div', { className: 'doc-gallery', role: 'list', 'aria-label': t(lang, 'docsGalleryLabel') });
        group = el(
          'section',
          { className: 'doc-gallery-group' },
          el('h2', { className: 'doc-gallery-month' }, formatMonthLabel(key, lang)),
          gallery
        );
        listWrap.appendChild(group);
      }
      gallery.appendChild(renderTile(doc));
    }
  }

  loadDocs();

  return el(
    'div',
    { className: 'stack' },
    el(
      'div',
      { className: 'page-header' },
      el(
        'div',
        { className: 'page-header-copy' },
        el('h1', { className: 'page-title' }, t(lang, 'docsTitle')),
        el('p', { className: 'page-subtitle' }, t(lang, 'docsSubtitle', { member: activeMember.name }))
      ),
      el(
        'div',
        { className: 'page-actions' },
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-primary',
            disabled: isReadOnly,
            onClick: () => navigate('/reports/upload'),
          },
          icon('upload', 'icon-sm'),
          t(lang, 'actionAddReport')
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-secondary',
            disabled: isReadOnly,
            onClick: () => navigate('/prescriptions/upload'),
          },
          icon('plus', 'icon-sm'),
          t(lang, 'actionAddPrescription')
        )
      )
    ),
    el(
      'div',
      { className: 'toolbar' },
      el('div', { className: 'search-input-wrap' }, icon('search', 'icon-sm search-icon'), searchInput),
      el('div', { className: 'toolbar-group' }, typeSelect, statusSelect, sortSelect)
    ),
    listWrap
  );
}
