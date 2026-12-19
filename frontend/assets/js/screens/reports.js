/**
 * Medical Report Screens: Upload, Review (Split Source + Editable Rows), and Confirmed Detail
 */

import {
  createId,
  el,
  evaluateReferenceRange,
  formatDateLocalized,
  validateUploadFile,
} from '../lib/utils.js';
import { getRangeFlagLabel, t } from '../i18n/index.js';
import { leaveUpload, navigate, replaceRoute, routeHref } from '../router.js';
import {
  createStatusTag,
  icon,
  renderLoadingState,
  renderNotFoundView,
  showToast,
  createTakePhotoButton,
} from '../components/ui.js';
import { SOMOY_API } from '../api/index.js';
import { deleteDocumentButton, renameDocumentButton, renderDocumentHero } from './documents.js';

function renderSourcePreviewContent(preview) {
  if (!preview) return null;
  if (preview.mimeType === 'application/pdf') {
    return el('iframe', {
      src: preview.url,
      title: preview.fileName || 'PDF preview',
    });
  }
  return el('img', {
    src: preview.url,
    alt: preview.fileName || 'Document preview',
    referrerpolicy: 'no-referrer',
  });
}

function createRangeTag(lang, flag) {
  const cls =
    flag === 'high' || flag === 'low'
      ? 'state-alert'
      : flag === 'within'
        ? 'state-confirmed'
        : 'state-neutral';
  return el('span', { className: `state-tag ${cls}` }, getRangeFlagLabel(lang, flag));
}

// ==========================================================================
// 1. Report Upload Screen
// ==========================================================================

export function renderReportUploadScreen(ctx) {
  const { lang, activeMember } = ctx;
  const isReadOnly = activeMember?.role !== 'owner';

  let selectedFile = null; // { url, mimeType, fileName, isObjectUrl }
  let stage = 'idle'; // 'idle' | 'processing' | 'error'
  let errorMsg = '';

  const stageWrap = el('div', { className: 'stack' });
  const fileInput = el('input', {
    type: 'file',
    accept: '.jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf',
    className: 'sr-only',
    disabled: isReadOnly,
    onChange: (e) => {
      const f = /** @type {HTMLInputElement} */ (e.target).files?.[0];
      if (f) handlePickedFile(f);
    },
  });

  function handlePickedFile(file) {
    errorMsg = '';
    const check = validateUploadFile(file);
    if (!check.ok) {
      errorMsg = t(lang, check.reason === 'size' ? 'uploadInvalidSize' : 'uploadInvalidType');
      renderStage();
      return;
    }
    if (selectedFile?.isObjectUrl) {
      try {
        URL.revokeObjectURL(selectedFile.url);
      } catch {
        // ignore
      }
    }
    cloud.checked = false;
    selectedFile = {
      file,
      url: URL.createObjectURL(file),
      mimeType: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
      fileName: file.name,
      isObjectUrl: true,
    };
    stage = 'idle';
    renderStage();
  }

  const cloud = el('input', { type: 'checkbox', disabled: isReadOnly });
  async function createDraft(readText) {
    if (isReadOnly || stage === 'processing') return;
    if (!selectedFile) {
      fileInput.click();
      return;
    }
    stage = 'processing';
    errorMsg = '';
    renderStage();
    try {
      const draft = await SOMOY_API.createReportDraft(activeMember.id, {
        file: selectedFile.file, readText, allowCloud: cloud.checked,
      });
      SOMOY_API.setEphemeralPreview(draft.id, selectedFile);
      navigate(`/reports/${draft.id}/review`);
    } catch (error) {
      stage = 'idle';
      errorMsg = error.message;
      renderStage();
    }
  }

  function renderStage() {
    stageWrap.innerHTML = '';

    if (stage === 'processing') {
      stageWrap.appendChild(
        el(
          'div',
          { className: 'sheet stack', role: 'status', 'aria-live': 'polite' },
          el('h2', { className: 'section-title' }, t(lang, 'liveReading')),
          renderLoadingState(lang)
        )
      );
      return;
    }

    if (errorMsg) {
      stageWrap.appendChild(
        el('div', { className: 'notice notice-alert', role: 'alert' }, el('p', {}, errorMsg))
      );
    }

    if (!selectedFile) {
      const dropzone = el(
        'div',
        {
          className: 'dropzone',
          onDragover: (e) => {
            e.preventDefault();
            if (!isReadOnly) dropzone.classList.add('is-dragover');
          },
          onDragleave: () => dropzone.classList.remove('is-dragover'),
          onDrop: (e) => {
            e.preventDefault();
            dropzone.classList.remove('is-dragover');
            if (isReadOnly) return;
            const f = e.dataTransfer?.files?.[0];
            if (f) handlePickedFile(f);
          },
        },
        icon('upload'),
        el('h2', { className: 'section-title' }, t(lang, 'uploadDropTitle')),
        el('p', { style: 'max-width: 54ch; font-size: 0.875rem;' }, t(lang, 'liveUploadHelp')),
        el(
          'div',
          { className: 'dropzone-actions' },
          createTakePhotoButton(lang, { disabled: isReadOnly, onFile: handlePickedFile }),
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-secondary',
              disabled: isReadOnly,
              onClick: () => fileInput.click(),
            },
            t(lang, 'uploadChooseFile')
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-ghost',
              disabled: isReadOnly,
              onClick: () => createDraft(false),
            },
            t(lang, 'uploadManualEntry')
          )
        )
      );
      stageWrap.appendChild(dropzone);
    } else {
      stageWrap.appendChild(
        el(
          'div',
          { className: 'notice notice-warn' },
          el('p', {}, t(lang, 'liveReviewNotice'))
        )
      );

      stageWrap.appendChild(
        el(
          'div',
          { className: 'review-split' },
          el(
            'div',
            { className: 'source-pane' },
            el(
              'div',
              { className: 'source-pane-header' },
              el('span', { className: 'mono', style: 'overflow: hidden; text-overflow: ellipsis;' }, selectedFile.fileName),
              el(
                'div',
                { className: 'toolbar-group' },
                createTakePhotoButton(lang, { small: true, onFile: handlePickedFile }),
                el(
                  'button',
                  { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => fileInput.click() },
                  t(lang, 'uploadReplaceFile')
                ),
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'btn btn-danger btn-sm',
                    onClick: () => {
                      selectedFile = null;
                      renderStage();
                    },
                  },
                  t(lang, 'uploadRemoveFile')
                )
              )
            ),
            el('div', { className: 'source-viewer' }, renderSourcePreviewContent(selectedFile))
          ),
          el(
            'div',
            { className: 'sheet stack' },
            el('h2', { className: 'section-title' }, t(lang, 'reportUploadTitle')),
            el('p', { style: 'font-size: 0.9rem;' }, t(lang, 'liveUploadHelp')),
            el('p', { className: 'field-help' }, t(lang, 'readingPrivacy')),
            el('label', { className: 'checkbox-row' }, cloud, el('span', {}, t(lang, 'allowCloudReading'))),
            el(
              'div',
              { className: 'stack-sm' },
              el(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-primary btn-lg',
                  disabled: isReadOnly,
                  onClick: () => createDraft(true),
                },
                t(lang, 'uploadReadDocument')
              ),
              el(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-secondary',
                  disabled: isReadOnly,
                  onClick: () => createDraft(false),
                },
                t(lang, 'uploadManualEntry')
              )
            )
          )
        )
      );
    }
  }

  renderStage();

  return el(
    'div',
    { className: 'stack' },
    fileInput,
    el(
      'div',
      { className: 'page-header' },
      el(
        'div',
        { className: 'page-header-copy' },
        el('h1', { className: 'page-title' }, t(lang, 'reportUploadTitle')),
        el('p', { className: 'page-subtitle' }, t(lang, 'reportUploadSub'))
      ),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: leaveUpload }, t(lang, 'actionBack'))
    ),
    stageWrap
  );
}

// ==========================================================================
// 2. Report Review Screen (Split View + Mobile Source Toggle)
// ==========================================================================

export function renderReportReviewScreen(ctx, docId) {
  const { lang, activeMember } = ctx;
  const isReadOnly = activeMember?.role !== 'owner';
  const root = el('div', { className: 'stack' }, renderLoadingState(lang));

  let doc = null;
  let mobileSourceCollapsed = false;
  let confirmChecked = false;
  let busy = false;

  async function init() {
    try {
      const res = await SOMOY_API.getDocument(activeMember.id, docId);
      doc = res.document;
      if (doc.type !== 'report') {
        root.innerHTML = '';
        root.appendChild(renderNotFoundView(lang, true));
        return;
      }
      if (doc.status === 'confirmed') {
        replaceRoute(`/reports/${doc.id}`);
        return;
      }
      render();
    } catch {
      root.innerHTML = '';
      root.appendChild(renderNotFoundView(lang, true));
    }
  }

  function render() {
    root.innerHTML = '';

    const preview = SOMOY_API.getEphemeralPreview(doc.id);

    // Left Pane: Source document preview (sticky on desktop, collapsible on mobile)
    const sourcePane = el(
      'div',
      { className: `source-pane ${mobileSourceCollapsed ? 'is-mobile-collapsed' : ''}` },
      el(
        'div',
        { className: 'source-pane-header' },
        el('span', {}, t(lang, 'sourcePaneTitle')),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-ghost btn-sm mobile-source-toggle',
            style: 'width: auto;',
            hidden: !preview,
            'aria-expanded': String(!mobileSourceCollapsed),
            onClick: (event) => {
              mobileSourceCollapsed = !mobileSourceCollapsed;
              sourcePane.classList.toggle('is-mobile-collapsed', mobileSourceCollapsed);
              event.currentTarget.setAttribute('aria-expanded', String(!mobileSourceCollapsed));
              event.currentTarget.textContent = t(lang, mobileSourceCollapsed ? 'toggleSourceShow' : 'toggleSourceHide');
            },
          },
          t(lang, mobileSourceCollapsed ? 'toggleSourceShow' : 'toggleSourceHide')
        )
      ),
      preview
        ? el('div', { className: 'source-viewer' }, renderSourcePreviewContent(preview))
        : el('p', { className: 'notice notice-warn' }, t(lang, 'sourceUnavailable'))
    );

    // Right Pane: Editable metadata & test rows
    const errBox = el('div', { className: 'notice notice-alert', hidden: true, role: 'alert' });
    const titleInput = el('input', {
      id: 'rep-title',
      className: 'input',
      value: doc.title || '',
      disabled: isReadOnly,
      onInput: (e) => {
        doc.title = /** @type {HTMLInputElement} */ (e.target).value;
      },
    });
    const dateInput = el('input', {
      id: 'rep-date',
      type: 'date',
      className: 'input',
      value: doc.documentDate || '',
      disabled: isReadOnly,
      onInput: (e) => {
        doc.documentDate = /** @type {HTMLInputElement} */ (e.target).value;
      },
    });
    const labInput = el('input', {
      id: 'rep-lab',
      className: 'input',
      value: doc.facility || '',
      disabled: isReadOnly,
      onInput: (e) => {
        doc.facility = /** @type {HTMLInputElement} */ (e.target).value;
      },
    });
    const notesInput = el('textarea', {
      id: 'rep-notes',
      className: 'textarea',
      disabled: isReadOnly,
      onInput: (e) => {
        doc.notes = /** @type {HTMLTextAreaElement} */ (e.target).value;
      },
    }, doc.notes || '');

    const rowsContainer = el('div', { className: 'stack-sm' });

    function renderRows() {
      rowsContainer.innerHTML = '';
      (doc.results || []).forEach((row, idx) => {
        const flagHolder = el('span', {});
        const updateFlag = () => {
          flagHolder.innerHTML = '';
          flagHolder.appendChild(createRangeTag(lang, evaluateReferenceRange(row.result, row.referenceRange)));
        };
        updateFlag();

        rowsContainer.appendChild(
          el(
            'div',
            { className: 'extract-row-card' },
            el(
              'div',
              { className: 'extract-row-head' },
              el('div', { className: 'toolbar-group' }, el('strong', { className: 'mono' }, `#${idx + 1}`), flagHolder),
              !isReadOnly && doc.results.length > 1
                ? el(
                    'button',
                    {
                      type: 'button',
                      className: 'btn btn-ghost btn-sm',
                      'aria-label': `${t(lang, 'actionDelete')} #${idx + 1}`,
                      onClick: () => {
                        doc.results.splice(idx, 1);
                        renderRows();
                      },
                    },
                    icon('trash', 'icon-sm'),
                    t(lang, 'actionDelete')
                  )
                : null
            ),
            el(
              'div',
              { className: 'extract-grid-4' },
              el(
                'div',
                { className: 'field' },
                el('label', { className: 'field-label', for: `tname-${row.id}` }, t(lang, 'reportColTest')),
                el('input', {
                  id: `tname-${row.id}`,
                  className: 'input',
                  value: row.testName || '',
                  disabled: isReadOnly,
                  onInput: (e) => {
                    row.testName = /** @type {HTMLInputElement} */ (e.target).value;
                  },
                })
              ),
              el(
                'div',
                { className: 'field' },
                el('label', { className: 'field-label', for: `tval-${row.id}` }, t(lang, 'reportColResult')),
                el('input', {
                  id: `tval-${row.id}`,
                  className: 'input mono',
                  value: row.result || '',
                  disabled: isReadOnly,
                  onInput: (e) => {
                    row.result = /** @type {HTMLInputElement} */ (e.target).value;
                    updateFlag();
                  },
                })
              ),
              el(
                'div',
                { className: 'field' },
                el('label', { className: 'field-label', for: `tunit-${row.id}` }, t(lang, 'reportColUnit')),
                el('input', {
                  id: `tunit-${row.id}`,
                  className: 'input mono',
                  value: row.unit || '',
                  disabled: isReadOnly,
                  onInput: (e) => {
                    row.unit = /** @type {HTMLInputElement} */ (e.target).value;
                  },
                })
              ),
              el(
                'div',
                { className: 'field' },
                el('label', { className: 'field-label', for: `trange-${row.id}` }, t(lang, 'reportColRange')),
                el('input', {
                  id: `trange-${row.id}`,
                  className: 'input mono',
                  value: row.referenceRange || '',
                  disabled: isReadOnly,
                  placeholder: 'e.g. 4.0 - 5.6',
                  onInput: (e) => {
                    row.referenceRange = /** @type {HTMLInputElement} */ (e.target).value;
                    updateFlag();
                  },
                })
              )
            )
          )
        );
        window.somoyAndroid?.ui?.reviewRow(ctx,rowsContainer.lastElementChild);
      });
    }
    renderRows();

    const confirmCheckbox = el('input', {
      id: 'rep-confirm-check',
      type: 'checkbox',
      checked: confirmChecked,
      disabled: isReadOnly,
      onChange: (e) => {
        confirmChecked = /** @type {HTMLInputElement} */ (e.target).checked;
      },
    });

    const saveDraftBtn = el(
      'button',
      {
        type: 'button',
        className: 'btn btn-secondary',
        disabled: isReadOnly,
        onClick: async () => {
          if (busy) return;
          busy = true;
          saveDraftBtn.disabled = confirmBtn.disabled = true;
          errBox.hidden = true;
          try {
            await SOMOY_API.saveReportDraft(activeMember.id, doc.id, doc);
            showToast(t(lang, 'liveDraftSaved'));
          } catch (err) {
            errBox.textContent = err.message;
            errBox.hidden = false;
          } finally {
            busy = false;
            saveDraftBtn.disabled = confirmBtn.disabled = isReadOnly;
          }
        },
      },
      t(lang, 'actionSaveDraft')
    );

    const confirmBtn = el(
      'button',
      {
        type: 'button',
        className: 'btn btn-primary',
        disabled: isReadOnly,
        onClick: async () => {
          if (busy) return;
          errBox.hidden = true;
          if (!doc.title.trim()) {
            errBox.textContent = t(lang, 'valRequired');
            errBox.hidden = false;
            return;
          }
          if (doc.results.some(row => (!row.testName.trim() || !row.result.trim()) &&
            [row.testName, row.result, row.unit, row.referenceRange].some(value => value?.trim()))) {
            errBox.textContent = lang === 'bn' ? 'পরীক্ষার নাম ও ফলাফল লিখুন বা অসম্পূর্ণ সারি সরান।' : 'Enter the test name and result or remove the incomplete row.';
            errBox.hidden = false;
            return;
          }
          const validRows = (doc.results || []).filter((r) => r.testName.trim() && r.result.trim());
          if (validRows.length === 0) {
            errBox.textContent = t(lang, 'reportNeedOneRow');
            errBox.hidden = false;
            return;
          }
          if (!confirmChecked) {
            errBox.textContent = t(lang, 'reportNeedConfirmCheck');
            errBox.hidden = false;
            return;
          }
          busy = true;
          confirmBtn.disabled = saveDraftBtn.disabled = true;
          try {
            await SOMOY_API.confirmReport(activeMember.id, doc.id, doc);
            showToast(t(lang, 'reportConfirmedToast'));
            if (window.somoyAndroid?.ui?.success(root,ctx,doc)) return;
            replaceRoute(`/reports/${doc.id}`);
          } catch (err) {
            errBox.textContent = err.message;
            errBox.hidden = false;
          } finally {
            busy = false;
            confirmBtn.disabled = saveDraftBtn.disabled = isReadOnly;
          }
        },
      },
      icon('check', 'icon-sm'),
      t(lang, 'reportConfirmBtn')
    );

    const editorPane = el(
      'div',
      { className: 'stack' },
      el('div', { className: 'notice notice-warn' }, el('p', {}, t(lang, 'liveReviewNotice'))),
      el(
        'div',
        { className: 'sheet form-stack' },
        el(
          'div',
          { className: 'field' },
          el('label', { className: 'field-label', for: 'rep-title' }, t(lang, 'reportMetaTitle')),
          titleInput
        ),
        el(
          'div',
          { className: 'form-grid' },
          el(
            'div',
            { className: 'field' },
            el('label', { className: 'field-label', for: 'rep-date' }, t(lang, 'reportMetaDate')),
            dateInput
          ),
          el(
            'div',
            { className: 'field' },
            el('label', { className: 'field-label', for: 'rep-lab' }, t(lang, 'reportMetaLab')),
            labInput
          )
        ),
        el(
          'div',
          { className: 'field' },
          el('label', { className: 'field-label', for: 'rep-notes' }, t(lang, 'rxFieldNotes')),
          notesInput
        )
      ),
      el(
        'div',
        { className: 'stack-sm' },
        el(
          'div',
          { className: 'section-header', style: 'margin-bottom: 0;' },
          el('h2', { className: 'section-title' }, t(lang, 'reportRowsTitle')),
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              disabled: isReadOnly,
              onClick: () => {
                doc.results.push({ id: createId('res'), testName: '', result: '', unit: '', referenceRange: '' });
                renderRows();
              },
            },
            icon('plus', 'icon-sm'),
            t(lang, 'reportAddRow')
          )
        ),
        rowsContainer
      ),
      el(
        'div',
        { className: 'sheet stack' },
        errBox,
        el('label', { className: 'checkbox-row' }, confirmCheckbox, el('span', {}, t(lang, 'reportConfirmCheck'))),
        el('div', { className: 'toolbar-group' }, saveDraftBtn, confirmBtn)
      )
    );

    window.somoyAndroid?.ui?.review(ctx,doc,sourcePane,editorPane);
    root.appendChild(
      el(
        'div',
        { className: 'stack' },
        el(
          'div',
          { className: 'page-header' },
          el(
            'div',
            { className: 'page-header-copy' },
            el(
              'div',
              { className: 'toolbar-group' },
              el('h1', { className: 'page-title' }, t(lang, 'reportReviewTitle')),
              createStatusTag(lang, doc.status)
            ),
            el('p', { className: 'page-subtitle' }, t(lang, 'reportReviewSub'))
          ),
          el('a', { className: 'btn btn-secondary btn-sm', href: routeHref('/documents') }, t(lang, 'actionBack'))
        ),
        el('div', { className: 'review-split' }, sourcePane, editorPane)
      )
    );
  }

  init();
  return root;
}

// ==========================================================================
// 3. Confirmed Report Detail Screen
// ==========================================================================

export function renderReportDetailScreen(ctx, docId) {
  const { lang, activeMember } = ctx;
  const isReadOnly = activeMember?.role !== 'owner';
  const root = el('div', { className: 'stack' }, renderLoadingState(lang));

  async function load() {
    try {
      const res = await SOMOY_API.getDocument(activeMember.id, docId);
      const doc = res.document;
      if (doc.type !== 'report') {
        root.innerHTML = '';
        root.appendChild(renderNotFoundView(lang, true));
        return;
      }
      if (doc.status === 'draft') {
        replaceRoute(`/reports/${doc.id}/review`);
        return;
      }

      const evaluated = (doc.results || []).map((r) => ({
        ...r,
        flag: evaluateReferenceRange(r.result, r.referenceRange),
      }));
      const highList = evaluated.filter((r) => r.flag === 'high');
      const lowList = evaluated.filter((r) => r.flag === 'low');
      const withinList = evaluated.filter((r) => r.flag === 'within');
      const unavailList = evaluated.filter((r) => r.flag === 'unavailable');

      const summaryParagraph =
        lang === 'bn'
          ? `এই নিশ্চিতকৃত রিপোর্টে মোট ${evaluated.length}টি টেস্টের মান রয়েছে। এর মধ্যে ${withinList.length}টি মুদ্রিত রেফারেন্স রেঞ্জের মধ্যে, ${highList.length}টি রেঞ্জের উপরে, ${lowList.length}টি রেঞ্জের নিচে এবং ${unavailList.length}টির ক্ষেত্রে সংখ্যাসূচক রেঞ্জ তুলনা করা সম্ভব হয়নি।`
          : `This confirmed report contains ${evaluated.length} recorded test result(s): ${withinList.length} within the printed reference range, ${highList.length} marked high, ${lowList.length} marked low, and ${unavailList.length} where a numeric reference range comparison was unavailable.`;

      const tbody = el('tbody', {});
      for (const row of evaluated) {
        tbody.appendChild(
          el(
            'tr',
            {},
            el('td', {}, el('strong', {}, row.testName)),
            el('td', { className: 'col-num' }, row.result),
            el('td', { className: 'mono' }, row.unit || '—'),
            el('td', { className: 'mono' }, row.referenceRange || '—'),
            el('td', {}, createRangeTag(lang, row.flag))
          )
        );
      }

      const preview = SOMOY_API.getEphemeralPreview(doc.id);

      root.innerHTML = '';
      root.appendChild(
        el(
          'div',
          { className: 'stack' },
          el(
            'div',
            { className: 'page-header' },
            el(
              'div',
              { className: 'page-header-copy' },
              el(
                'div',
                { className: 'toolbar-group' },
                el('h1', { className: 'page-title' }, doc.title),
                createStatusTag(lang, doc.status)
              ),
              el(
                'div',
                { className: 'meta-line' },
                el('span', {}, t(lang, 'typeReport')),
                el('span', { className: 'meta-sep' }, '·'),
                el('span', { className: 'mono' }, formatDateLocalized(doc.documentDate, lang)),
                doc.facility ? el('span', { className: 'meta-sep' }, '·') : null,
                doc.facility ? el('span', {}, doc.facility) : null
              )
            ),
            el(
              'div',
              { className: 'page-actions' },
              el('a', { className: 'btn btn-secondary btn-sm', href: routeHref('/timeline') }, t(lang, 'navTimeline')),
              el('a', { className: 'btn btn-secondary btn-sm', href: routeHref('/documents') }, t(lang, 'actionBack')),
              isReadOnly ? null : renameDocumentButton(lang, activeMember.id, doc, () => load()),
              isReadOnly ? null : deleteDocumentButton(lang, activeMember.id, doc, () => navigate('/documents'))
            )
          ),
          renderDocumentHero(lang, activeMember.id, doc, preview),
          el(
            'section',
            { className: 'sheet-obsidian stack-sm' },
            el(
              'span',
              { className: 'obsidian-kicker' },
              icon('sparkle', 'icon-sm'),
              t(lang, 'reportSummaryHeading')
            ),
            el(
              'p',
              { className: 'atoms-obsidian-headline' },
              lang === 'bn'
                ? [
                    `এই নিশ্চিতকৃত রিপোর্টে মোট `,
                    el('span', { className: 'atoms-brand-text' }, `${evaluated.length}টি টেস্টের মান`),
                    ` যাচাই করা হয়েছে।`,
                  ]
                : [
                    `This confirmed report records `,
                    el('span', { className: 'atoms-brand-text' }, `${evaluated.length} verified test result(s)`),
                    `.`,
                  ]
            ),
            el('p', { style: 'color: var(--obsidian-ink); font-size: 0.94rem; line-height: 1.62; opacity: 0.92;' }, summaryParagraph),
            el('p', { style: 'color: var(--obsidian-muted); font-size: 0.82rem;' }, t(lang, 'reportSummaryNoDiag'))
          ),
          el(
            'section',
            { className: 'sheet sheet-flush' },
            el(
              'div',
              { className: 'table-wrap' },
              el(
                'table',
                { className: 'data-table' },
                el(
                  'thead',
                  {},
                  el(
                    'tr',
                    {},
                    el('th', {}, t(lang, 'reportColTest')),
                    el('th', { className: 'col-num' }, t(lang, 'reportColResult')),
                    el('th', {}, t(lang, 'reportColUnit')),
                    el('th', {}, t(lang, 'reportColRange')),
                    el('th', {}, t(lang, 'reportColStatus'))
                  )
                ),
                tbody
              )
            )
          ),
          el(
            'details',
            { className: 'disclosure' },
            el('summary', {}, t(lang, 'reportExpandDetails')),
            el(
              'div',
              { className: 'disclosure-body stack' },
              el(
                'div',
                { className: 'meta-line' },
                el('span', {}, `${t(lang, 'reportMetaLab')}: ${doc.facility || '—'}`),
                el('span', { className: 'meta-sep' }, '·'),
                el('span', { className: 'mono' }, `ID: ${doc.id}`)
              ),
              doc.notes ? el('p', { style: 'font-size: 0.9rem;' }, doc.notes) : null,
              preview && preview.mimeType === 'application/pdf'
                ? el('div', { className: 'source-viewer' }, renderSourcePreviewContent(preview))
                : null
            )
          )
        )
      );
    } catch {
      root.innerHTML = '';
      root.appendChild(renderNotFoundView(lang, true));
    }
  }

  load();
  return root;
}
