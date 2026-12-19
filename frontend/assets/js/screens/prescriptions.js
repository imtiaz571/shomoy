/**
 * Prescription Screens:
 * 1. Upload (with interactive medicine area selection & document reading)
 * 2. Review (uncertain fields highlighted, blank unclear values, explicit verification)
 * 3. Separate Schedule Proposal Review (never activated until caregiver explicitly confirms)
 * 4. Confirmed Detail (with linked schedules)
 */

import { createId, describeDosePattern, el, formatDateLocalized, validateUploadFile } from '../lib/utils.js';
import { getTimeOfDayLabel, t } from '../i18n/index.js';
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

function createInteractiveRegionViewer({ preview, lang, crop, onSelectRegion, onRetryRegion, disabled }) {
  const stage = el('div', { className: 'region-stage' });
  if (preview.mimeType === 'application/pdf') {
    stage.appendChild(el('iframe', { src: preview.url, title: preview.fileName }));
    return { stage, presetBar: null };
  }

  const image = el('img', {
    src: preview.url, alt: preview.fileName, draggable: 'false', referrerpolicy: 'no-referrer',
  });
  if (disabled) {
    stage.appendChild(image);
    return { stage, presetBar: null };
  }

  const selection = el('div', { className: 'region-box', hidden: true });
  const overlay = el('div', { className: 'region-overlay', 'aria-hidden': 'true' }, selection);
  const retry = onRetryRegion ? el('button', {
    type: 'button', className: 'btn btn-secondary btn-sm',
    onClick: async () => {
      retry.disabled = true;
      try { await onRetryRegion(crop); }
      finally { retry.disabled = !crop; }
    },
  }, t(lang, 'rxRetryRegionBtn')) : null;
  const reset = el('button', {
    type: 'button', className: 'btn btn-ghost btn-sm',
    onClick: () => setCrop(null),
  }, t(lang, 'rxReadWhole'));

  function setCrop(value) {
    crop = value;
    selection.hidden = !value;
    reset.hidden = !value;
    if (retry) retry.disabled = !value;
    if (value) {
      selection.style.left = `${value.left}%`;
      selection.style.top = `${value.top}%`;
      selection.style.width = `${value.right - value.left}%`;
      selection.style.height = `${value.bottom - value.top}%`;
    }
    onSelectRegion(value);
  }

  function point(event) {
    const bounds = overlay.getBoundingClientRect();
    const percent = (coordinate, origin, length) =>
      Math.round(Math.max(0, Math.min(100, (coordinate - origin) / length * 100)));
    return { x: percent(event.clientX, bounds.left, bounds.width), y: percent(event.clientY, bounds.top, bounds.height) };
  }

  let start = null;
  overlay.addEventListener('pointerdown', event => {
    start = point(event);
    overlay.setPointerCapture(event.pointerId);
  });
  overlay.addEventListener('pointermove', event => {
    if (!start) return;
    const next = point(event);
    setCrop({
      left: Math.min(start.x, next.x), top: Math.min(start.y, next.y),
      right: Math.max(start.x, next.x), bottom: Math.max(start.y, next.y),
    });
  });
  function finishSelection() {
    if (!start) return;
    start = null;
    if (crop && (crop.right - crop.left < 10 || crop.bottom - crop.top < 10)) setCrop(null);
  }
  overlay.addEventListener('pointerup', finishSelection);
  overlay.addEventListener('pointercancel', finishSelection);
  setCrop(crop);
  stage.append(image, overlay);
  return { stage, presetBar: el('div', { className: 'region-presets' },
    el('p', { className: 'field-help' }, t(lang, 'rxRegionHint')), retry, reset) };
}

// ==========================================================================
// 1. Prescription Upload Screen
// ==========================================================================

export function renderPrescriptionUploadScreen(ctx) {
  const { lang, activeMember } = ctx;
  const isReadOnly = activeMember?.role !== 'owner';

  let selectedFile = null;
  let crop = null;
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
    crop = null;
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
      const draft = await SOMOY_API.createPrescriptionDraft(activeMember.id, {
        file: selectedFile.file, readText, allowCloud: cloud.checked, crop,
      });
      SOMOY_API.setEphemeralPreview(draft.id, selectedFile);
      if (readText && !draft.medicines.some((m) => m.name?.trim())) showToast(t(lang, 'rxNoMedicinesRead'));
      navigate(`/prescriptions/${draft.id}/review`);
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
      stageWrap.appendChild(el('div', { className: 'notice notice-alert', role: 'alert' }, el('p', {}, errorMsg)));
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
          el('button', { type: 'button', className: 'btn btn-secondary', disabled: isReadOnly, onClick: () => fileInput.click() }, t(lang, 'uploadChooseFile')),
          el('button', { type: 'button', className: 'btn btn-ghost', disabled: isReadOnly, onClick: () => createDraft(false) }, t(lang, 'uploadManualEntry'))
        )
      );
      stageWrap.appendChild(dropzone);
    } else {
      const regionViewer = createInteractiveRegionViewer({
        preview: selectedFile, lang, disabled: isReadOnly, crop,
        onSelectRegion: selection => { crop = selection; },
      });

      stageWrap.appendChild(el('div', { className: 'notice notice-warn' }, el('p', {}, t(lang, 'liveReviewNotice'))));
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
                el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => fileInput.click() }, t(lang, 'uploadReplaceFile')),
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
            el('div', { className: 'source-viewer' }, regionViewer.stage),
            regionViewer.presetBar
          ),
          el(
            'div',
            { className: 'sheet stack' },
            el('h2', { className: 'section-title' }, t(lang, 'rxUploadTitle')),
            el('p', { style: 'font-size: 0.9rem;' }, t(lang, 'rxUploadSub')),
            el('p', { className: 'field-help' }, t(lang, 'readingPrivacy')),
            el('label', { className: 'checkbox-row' }, cloud, el('span', {}, t(lang, 'allowCloudReading'))),
            el(
              'div',
              { className: 'stack-sm' },
              el('button', { type: 'button', className: 'btn btn-primary btn-lg', disabled: isReadOnly, onClick: () => createDraft(true) }, t(lang, 'uploadReadDocument')),
              el('button', { type: 'button', className: 'btn btn-secondary', disabled: isReadOnly, onClick: () => createDraft(false) }, t(lang, 'uploadManualEntry'))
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
        el('h1', { className: 'page-title' }, t(lang, 'rxUploadTitle')),
        el('p', { className: 'page-subtitle' }, t(lang, 'rxUploadSub'))
      ),
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: leaveUpload }, t(lang, 'actionBack'))
    ),
    stageWrap
  );
}

// ==========================================================================
// 2. Prescription Review Screen (Split View + Region Re-read + Uncertain Highlight)
// ==========================================================================

export function renderPrescriptionReviewScreen(ctx, docId) {
  const { lang, activeMember } = ctx;
  const isReadOnly = activeMember?.role !== 'owner';
  const root = el('div', { className: 'stack' }, renderLoadingState(lang));

  let doc = null;
  let mobileSourceCollapsed = false;
  let selectedRegion = null;
  let confirmChecked = false;
  let busy = false;

  async function init() {
    try {
      const res = await SOMOY_API.getDocument(activeMember.id, docId);
      doc = res.document;
      if (doc.type !== 'prescription') {
        root.innerHTML = '';
        root.appendChild(renderNotFoundView(lang, true));
        return;
      }
      if (doc.status === 'confirmed') {
        replaceRoute(`/prescriptions/${doc.id}`);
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

    let sourceContent;
    let regionBar = null;
    if (preview) {
      const rv = createInteractiveRegionViewer({
        preview,
        lang,
        crop: selectedRegion,
        disabled: isReadOnly,
        onSelectRegion: (k) => {
          selectedRegion = k;
        },
        onRetryRegion: async (k) => {
          selectedRegion = k;
          try {
            const allowCloud = window.confirm(t(lang, 'confirmCloudRetry'));
            doc = await SOMOY_API.retryPrescriptionRegion(activeMember.id, doc.id, k, allowCloud);
            render();
          } catch (error) {
            showToast(error.message, 'error');
          }
        },
      });
      sourceContent = el('div', { className: 'source-viewer' }, rv.stage);
      regionBar = rv.presetBar;
    } else {
      sourceContent = el('p', { className: 'notice notice-warn' }, t(lang, 'sourceUnavailable'));
    }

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
      sourceContent,
      regionBar
    );

    const errBox = el('div', { className: 'notice notice-alert', hidden: true, role: 'alert' });
    const medsWrap = el('div', { className: 'stack-sm' });

    function renderMeds() {
      medsWrap.innerHTML = '';
      (doc.medicines || []).forEach((med, idx) => {
        const uncertain = new Set(med.uncertainFields || []);
        const isUncertain = (field) => uncertain.has(field);
        const patternHint = el('span', { className: 'field-help', id: `mpat-${med.id}` }, describeDosePattern(med.frequency, lang));
        patternHint.hidden = !patternHint.textContent;

        medsWrap.appendChild(
          el(
            'div',
            { className: `extract-row-card ${uncertain.size > 0 ? 'has-uncertain' : ''}` },
            el(
              'div',
              { className: 'extract-row-head' },
              el(
                'div',
                { className: 'toolbar-group' },
                el('strong', { className: 'mono' }, `#${idx + 1}`),
                uncertain.size > 0
                  ? el('span', { className: 'state-tag state-warn' }, t(lang, 'rxUncertainTag'))
                  : null
              ),
              !isReadOnly && doc.medicines.length > 1
                ? el(
                    'button',
                    {
                      type: 'button',
                      className: 'btn btn-ghost btn-sm',
                      onClick: () => {
                        doc.medicines.splice(idx, 1);
                        renderMeds();
                      },
                    },
                    icon('trash', 'icon-sm'),
                    t(lang, 'actionDelete')
                  )
                : null
            ),
            el(
              'div',
              { className: 'extract-grid-med' },
              el(
                'div',
                { className: 'field' },
                el('label', { className: 'field-label', for: `mname-${med.id}` }, t(lang, 'rxFieldName')),
                el('input', {
                  id: `mname-${med.id}`,
                  className: `input ${isUncertain('name') ? 'is-uncertain' : ''}`,
                  value: med.name || '',
                  disabled: isReadOnly,
                  onInput: (e) => {
                    med.name = /** @type {HTMLInputElement} */ (e.target).value;
                  },
                }),
                med.asWritten && med.asWritten !== med.name
                  ? el('span', { className: 'field-help', id: `masw-${med.id}` }, t(lang, 'rxAsWritten', { text: med.asWritten }))
                  : null
              ),
              el(
                'div',
                { className: 'field' },
                el('label', { className: 'field-label', for: `mstr-${med.id}` }, t(lang, 'rxFieldStrength')),
                el('input', {
                  id: `mstr-${med.id}`,
                  className: `input mono ${isUncertain('strength') ? 'is-uncertain' : ''}`,
                  value: med.strength || '',
                  disabled: isReadOnly,
                  onInput: (e) => {
                    med.strength = /** @type {HTMLInputElement} */ (e.target).value;
                  },
                })
              ),
              el(
                'div',
                { className: 'field' },
                el('label', { className: 'field-label', for: `mdose-${med.id}` }, t(lang, 'rxFieldDose')),
                el('input', {
                  id: `mdose-${med.id}`,
                  className: `input ${isUncertain('prescribedDose') ? 'is-uncertain' : ''}`,
                  value: med.prescribedDose || '',
                  disabled: isReadOnly,
                  onInput: (e) => {
                    med.prescribedDose = /** @type {HTMLInputElement} */ (e.target).value;
                  },
                })
              ),
              el(
                'div',
                { className: 'field' },
                el('label', { className: 'field-label', for: `mfreq-${med.id}` }, t(lang, 'rxFieldFreq')),
                el('input', {
                  id: `mfreq-${med.id}`,
                  className: `input ${isUncertain('frequency') ? 'is-uncertain' : ''}`,
                  value: med.frequency || '',
                  disabled: isReadOnly,
                  onInput: (e) => {
                    med.frequency = /** @type {HTMLInputElement} */ (e.target).value;
                    patternHint.textContent = describeDosePattern(med.frequency, lang);
                    patternHint.hidden = !patternHint.textContent;
                  },
                }),
                patternHint
              ),
              el(
                'div',
                { className: 'field' },
                el('label', { className: 'field-label', for: `mtod-${med.id}` }, t(lang, 'rxFieldTod')),
                el(
                  'select',
                  {
                    id: `mtod-${med.id}`,
                    className: `select ${isUncertain('timeOfDay') ? 'is-uncertain' : ''}`,
                    disabled: isReadOnly,
                    onChange: (e) => {
                      med.timeOfDay = /** @type {HTMLSelectElement} */ (e.target).value;
                    },
                  },
                  el('option', { value: '', selected: !med.timeOfDay }, t(lang, 'todUnspecified')),
                  el('option', { value: 'morning', selected: med.timeOfDay === 'morning' }, t(lang, 'todMorning')),
                  el('option', { value: 'midday', selected: med.timeOfDay === 'midday' }, t(lang, 'todMidday')),
                  el('option', { value: 'evening', selected: med.timeOfDay === 'evening' }, t(lang, 'todEvening')),
                  el('option', { value: 'night', selected: med.timeOfDay === 'night' }, t(lang, 'todNight'))
                )
              ),
              el(
                'div',
                { className: 'field' },
                el('label', { className: 'field-label', for: `mmeal-${med.id}` }, t(lang, 'rxFieldMeal')),
                el('input', {
                  id: `mmeal-${med.id}`,
                  className: `input ${isUncertain('mealInstructions') ? 'is-uncertain' : ''}`,
                  value: med.mealInstructions || '',
                  disabled: isReadOnly,
                  onInput: (e) => {
                    med.mealInstructions = /** @type {HTMLInputElement} */ (e.target).value;
                  },
                })
              ),
              el(
                'div',
                { className: 'field' },
                el('label', { className: 'field-label', for: `mdur-${med.id}` }, t(lang, 'rxFieldDuration')),
                el('input', {
                  id: `mdur-${med.id}`,
                  className: `input ${isUncertain('duration') ? 'is-uncertain' : ''}`,
                  value: med.duration || '',
                  disabled: isReadOnly,
                  placeholder: lang === 'bn' ? 'অস্পষ্ট — মূল নথি দেখে লিখুন' : 'Unclear — enter from paper',
                  onInput: (e) => {
                    med.duration = /** @type {HTMLInputElement} */ (e.target).value;
                  },
                })
              ),
              el(
                'div',
                { className: 'field', style: 'grid-column: span 2;' },
                el('label', { className: 'field-label', for: `mnote-${med.id}` }, t(lang, 'rxFieldNotes')),
                el('input', {
                  id: `mnote-${med.id}`,
                  className: 'input',
                  value: med.notes || '',
                  disabled: isReadOnly,
                  onInput: (e) => {
                    med.notes = /** @type {HTMLInputElement} */ (e.target).value;
                  },
                })
              )
            )
          )
        );
        window.somoyAndroid?.ui?.reviewRow(ctx,medsWrap.lastElementChild);
      });
    }
    renderMeds();

    const confirmCheckbox = el('input', {
      id: 'rx-confirm-check',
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
            await SOMOY_API.savePrescriptionDraft(activeMember.id, doc.id, doc);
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
          if (!doc.medicines.some(m => m.name.trim()) || doc.medicines.some(m =>
            !m.name.trim() && [m.strength, m.prescribedDose, m.frequency, m.mealInstructions, m.duration, m.notes, m.timeOfDay, m.suggestedTime]
              .some(value => value?.trim()))) {
            errBox.textContent = lang === 'bn' ? 'প্রতিটি ওষুধের নাম লিখুন বা অসম্পূর্ণ সারি সরান।' : 'Enter a name for each medicine or remove the incomplete row.';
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
            await SOMOY_API.confirmPrescription(activeMember.id, doc.id, doc);
            showToast(t(lang, 'rxConfirmedNoScheduleToast'));
            // Proceed to separate Schedule Proposal Review step!
            replaceRoute(`/prescriptions/${doc.id}/schedules`);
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
      t(lang, 'rxConfirmBtn')
    );

    const editorPane = el(
      'div',
      { className: 'stack' },
      el('div', { className: 'notice notice-warn' }, el('p', {}, t(lang, 'liveReviewNotice'))),
      doc.readText && (doc.medicines || []).every((m) => !m.name?.trim() && !m.strength?.trim() && !m.prescribedDose?.trim() && !m.frequency?.trim())
        ? el(
            'div',
            { className: 'notice notice-warn', role: 'status', id: 'rx-read-text' },
            el(
              'div',
              { className: 'stack-sm', style: 'width: 100%;' },
              el('strong', {}, t(lang, 'rxReadTextHeading')),
              el('pre', { style: 'white-space: pre-wrap; margin: 0;' }, doc.readText),
              el('p', {}, t(lang, 'rxNoMedicinesRead'))
            )
          )
        : null,
      el(
        'div',
        { className: 'sheet form-stack' },
        el(
          'div',
          { className: 'field' },
          el('label', { className: 'field-label', for: 'rx-title' }, t(lang, 'rxMetaTitle')),
          el('input', {
            id: 'rx-title',
            className: 'input',
            value: doc.title || '',
            disabled: isReadOnly,
            onInput: (e) => {
              doc.title = /** @type {HTMLInputElement} */ (e.target).value;
            },
          })
        ),
        el(
          'div',
          { className: 'form-grid' },
          el(
            'div',
            { className: 'field' },
            el('label', { className: 'field-label', for: 'rx-date' }, t(lang, 'rxMetaDate')),
            el('input', {
              id: 'rx-date',
              type: 'date',
              className: 'input',
              value: doc.documentDate || '',
              disabled: isReadOnly,
              onInput: (e) => {
                doc.documentDate = /** @type {HTMLInputElement} */ (e.target).value;
              },
            })
          ),
          el(
            'div',
            { className: 'field' },
            el('label', { className: 'field-label', for: 'rx-doc' }, t(lang, 'rxMetaDoctor')),
            el('input', {
              id: 'rx-doc',
              className: 'input',
              value: doc.doctorName || '',
              disabled: isReadOnly,
              onInput: (e) => {
                doc.doctorName = /** @type {HTMLInputElement} */ (e.target).value;
              },
            })
          )
        ),
        el(
          'div',
          { className: 'field' },
          el('label', { className: 'field-label', for: 'rx-clinic' }, t(lang, 'rxMetaClinic')),
          el('input', {
            id: 'rx-clinic',
            className: 'input',
            value: doc.facility || '',
            disabled: isReadOnly,
            onInput: (e) => {
              doc.facility = /** @type {HTMLInputElement} */ (e.target).value;
            },
          })
        )
      ),
      el(
        'div',
        { className: 'stack-sm' },
        el(
          'div',
          { className: 'section-header', style: 'margin-bottom: 0;' },
          el('h2', { className: 'section-title' }, t(lang, 'rxMedsHeading')),
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              disabled: isReadOnly,
              onClick: () => {
                doc.medicines.push({
                  id: createId('med'),
                  name: '',
                  strength: '',
                  prescribedDose: '',
                  frequency: '',
                  timeOfDay: '',
                  suggestedTime: '',
                  mealInstructions: '',
                  duration: '',
                  durationDays: null,
                  notes: '',
                  uncertainFields: [],
                });
                renderMeds();
              },
            },
            icon('plus', 'icon-sm'),
            t(lang, 'rxAddMed')
          )
        ),
        medsWrap
      ),
      el(
        'div',
        { className: 'sheet stack' },
        errBox,
        el('label', { className: 'checkbox-row' }, confirmCheckbox, el('span', {}, t(lang, 'rxConfirmCheck'))),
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
              el('h1', { className: 'page-title' }, t(lang, 'rxReviewTitle')),
              createStatusTag(lang, doc.status)
            ),
            el('p', { className: 'page-subtitle' }, t(lang, 'rxReviewSub'))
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
// 3. Separate Proposed Medicine Reminder Review Step
// ==========================================================================

export function renderPrescriptionProposalsScreen(ctx, docId) {
  const { lang, activeMember } = ctx;
  const isReadOnly = activeMember?.role !== 'owner';
  const root = el('div', { className: 'stack' }, renderLoadingState(lang));

  let busy = false;

  async function load() {
    try {
      const res = await SOMOY_API.getDocument(activeMember.id, docId, { includePreview: false });
      const doc = res.document;
      if (doc.type !== 'prescription' || doc.status !== 'confirmed') {
        root.innerHTML = '';
        root.appendChild(renderNotFoundView(lang, true));
        return;
      }

      const proposals = res.proposals.map((p) => ({
        ...p,
        selected: !p.alreadyLinked && !p.timeAmbiguous,
      }));

      const errBox = el('div', { className: 'notice notice-alert', hidden: true, role: 'alert' });
      const cardsWrap = el('div', { className: 'stack' });

      for (const prop of proposals) {
        const disabledRow = isReadOnly || prop.alreadyLinked;
        const selCheck = el('input', {
          id: `prop-sel-${prop.sourceMedicineId}`,
          type: 'checkbox',
          checked: prop.selected,
          disabled: disabledRow,
          onChange: (e) => {
            prop.selected = /** @type {HTMLInputElement} */ (e.target).checked;
          },
        });
        const timeInput = el('input', {
          id: `prop-time-${prop.sourceMedicineId}`,
          type: 'text',
          placeholder: 'HH:MM',
          className: `input mono ${prop.timeAmbiguous && !prop.time ? 'is-uncertain' : ''}`,
          value: prop.time || '',
          disabled: disabledRow,
          onInput: (e) => {
            prop.time = /** @type {HTMLInputElement} */ (e.target).value;
            e.target.classList.toggle('is-uncertain', prop.timeAmbiguous && !prop.time);
          },
        });
        const clockLabel = lang === 'bn' ? 'প্রথম রিমাইন্ডারের সময় বেছে নিন' : 'Choose first reminder time';
        const clockInput = el('input', {
          type: 'time',
          className: 'sr-only',
          tabindex: '-1',
          'aria-label': clockLabel,
          disabled: disabledRow,
          onChange: (e) => {
            if (!e.target.value) return;
            const times = timeInput.value.split(',');
            times[0] = e.target.value;
            timeInput.value = times.join(',');
            timeInput.dispatchEvent(new Event('input', { bubbles: true }));
          },
        });
        const clockButton = typeof clockInput.showPicker === 'function' ? el('button', {
          type: 'button',
          className: 'btn btn-secondary',
          'aria-label': clockLabel,
          title: clockLabel,
          disabled: disabledRow,
          onClick: () => {
            clockInput.value = timeInput.value.split(',')[0].trim();
            try {
              clockInput.showPicker();
            } catch {
              timeInput.focus();
            }
          },
        }, icon('clock')) : null;
        const startInput = el('input', {
          id: `prop-start-${prop.sourceMedicineId}`,
          type: 'date',
          className: 'input',
          value: prop.startDate || '',
          disabled: disabledRow,
          onInput: (e) => {
            prop.startDate = /** @type {HTMLInputElement} */ (e.target).value;
          },
        });
        const durInput = el('input', {
          id: `prop-dur-${prop.sourceMedicineId}`,
          type: 'number',
          min: '1',
          className: 'input mono',
          value: prop.durationDays ?? '',
          disabled: disabledRow,
          onInput: (e) => {
            prop.durationDays = /** @type {HTMLInputElement} */ (e.target).value;
          },
        });

        cardsWrap.appendChild(
          el(
            'div',
            { className: 'sheet proposal-grid' },
            el(
              'div',
              { className: 'source-instruction-box stack-sm' },
              el('span', { className: 'field-label' }, t(lang, 'rxProposalSourceHeading')),
              el('strong', {}, `${prop.medicineName}${prop.strength ? ' ' + prop.strength : ''}`),
              el(
                'div',
                { className: 'meta-line' },
                el('span', {}, prop.dose || '—'),
                el('span', { className: 'meta-sep' }, '·'),
                el('span', {}, prop.frequency || '—')
              ),
              prop.mealInstructions ? el('p', { style: 'font-size: 0.85rem;' }, prop.mealInstructions) : null,
              prop.durationLabel ? el('p', { className: 'field-help' }, `${t(lang, 'rxFieldDuration')}: ${prop.durationLabel}`) : null,
              prop.notes ? el('p', { className: 'field-help' }, prop.notes) : null
            ),
            el(
              'div',
              { className: 'form-stack' },
              prop.alreadyLinked
                ? el('span', { className: 'state-tag state-confirmed' }, t(lang, 'rxProposalAlreadyLinked'))
                : el(
                    'label',
                    { className: 'checkbox-row' },
                    selCheck,
                    el('strong', {}, t(lang, 'rxProposalSelect'))
                  ),
              el(
                'div',
                { className: 'form-grid' },
                el(
                  'div',
                  { className: 'field' },
                  el('label', { className: 'field-label', for: `prop-time-${prop.sourceMedicineId}` }, t(lang, 'rxProposalTimeLabel')),
                  el('div', { className: 'rx-proposal-time' }, timeInput, clockButton, clockButton ? clockInput : null),
                  prop.timeAmbiguous ? el('span', { className: 'field-help' }, t(lang, 'rxProposalAmbiguousHelp')) : null,
                  prop.followMeals ? el('span', { className: 'field-help', id: `prop-meal-${prop.sourceMedicineId}` }, t(lang, 'rxProposalMealBased')) : null
                ),
                el(
                  'div',
                  { className: 'field' },
                  el('label', { className: 'field-label', for: `prop-start-${prop.sourceMedicineId}` }, t(lang, 'rxProposalStartDate')),
                  startInput
                )
              ),
              el(
                'div',
                { className: 'field' },
                el('label', { className: 'field-label', for: `prop-dur-${prop.sourceMedicineId}` }, t(lang, 'rxProposalDurationDays')),
                durInput
              )
            )
          )
        );
      }

      const activateBtn = el(
        'button',
        {
          type: 'button',
          className: 'btn btn-primary',
          disabled: isReadOnly || proposals.every((p) => p.alreadyLinked),
          onClick: async () => {
            if (busy) return;
            errBox.hidden = true;
            const chosen = proposals.filter((p) => p.selected && !p.alreadyLinked);
            if (chosen.length === 0) {
              errBox.textContent = t(lang, 'rxProposalNeedSelection');
              errBox.hidden = false;
              return;
            }
            if (chosen.some(p => !(p.time || '').split(',').every(time => /^([01]\d|2[0-3]):[0-5]\d$/.test(time.trim())))) {
              errBox.textContent = t(lang, 'rxProposalNeedTime');
              errBox.hidden = false;
              return;
            }
            busy = true;
            activateBtn.disabled = true;
            try {
              const result = await SOMOY_API.activateSchedules(activeMember.id, doc.id, chosen);
              showToast(t(lang, 'rxProposalActivatedToast', { count: result.created.length }));
              if (result.created.length && window.somoyAndroid?.ui?.success(root,ctx,doc,chosen)) return;
              replaceRoute(`/prescriptions/${doc.id}`);
            } catch (err) {
              errBox.textContent = err.message;
              errBox.hidden = false;
            } finally {
              busy = false;
              activateBtn.disabled = isReadOnly;
            }
          },
        },
        icon('check', 'icon-sm'),
        t(lang, 'rxProposalActivateBtn')
      );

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
              el('h1', { className: 'page-title' }, t(lang, 'rxProposalTitle')),
              el('p', { className: 'page-subtitle' }, t(lang, 'rxProposalSub'))
            ),
            el('a', { className: 'btn btn-secondary btn-sm', href: routeHref(`/prescriptions/${doc.id}`) }, t(lang, 'rxProposalSkipBtn'))
          ),
          cardsWrap,
          errBox,
          !proposals.length || isReadOnly ? el('div', { className: 'sheet stack-sm' },
            el('p', {}, lang === 'bn' ? 'চালু করার মতো নতুন রিমাইন্ডার নেই।' : 'No new reminders are available for this prescription.'),
            el('a', { className: 'btn btn-primary', href: routeHref('/medicines') }, t(lang, 'navMedicines'))
          ) : el(
            'div',
            { className: 'toolbar-group' },
            activateBtn,
            el('a', { className: 'btn btn-secondary', href: routeHref(`/prescriptions/${doc.id}`) }, t(lang, 'rxProposalSkipBtn'))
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

// ==========================================================================
// 4. Confirmed Prescription Detail Screen
// ==========================================================================

export function renderPrescriptionDetailScreen(ctx, docId) {
  const { lang, activeMember } = ctx;
  const isReadOnly = activeMember?.role !== 'owner';
  const root = el('div', { className: 'stack' }, renderLoadingState(lang));

  async function load() {
    try {
      const res = await SOMOY_API.getDocument(activeMember.id, docId);
      const doc = res.document;
      if (doc.type !== 'prescription') {
        root.innerHTML = '';
        root.appendChild(renderNotFoundView(lang, true));
        return;
      }
      if (doc.status === 'draft') {
        replaceRoute(`/prescriptions/${doc.id}/review`);
        return;
      }

      const tbody = el('tbody', {});
      for (const m of doc.medicines || []) {
        tbody.appendChild(
          el(
            'tr',
            {},
            el('td', {}, el('strong', {}, m.name), m.strength ? el('div', { className: 'field-help mono' }, m.strength) : null),
            el('td', {}, m.prescribedDose || '—'),
            el('td', {}, m.frequency || '—'),
            el('td', {}, m.timeOfDay ? getTimeOfDayLabel(lang, m.timeOfDay) : t(lang, 'todUnspecified')),
            el('td', {}, m.mealInstructions || '—'),
            el('td', {}, m.duration || '—')
          )
        );
      }

      const linkedSection = el('section', { className: 'sheet stack-sm' });
      linkedSection.appendChild(
        el(
          'div',
          { className: 'section-header', style: 'margin-bottom: 0;' },
          el('h2', { className: 'section-title' }, t(lang, 'rxLinkedSchedules')),
        )
      );

      if (res.linkedSchedules.length === 0) {
        linkedSection.appendChild(el('p', {}, t(lang, 'rxNoLinkedSchedules')));
      } else {
        const list = el('div', { className: 'row-list' });
        for (const sch of res.linkedSchedules) {
          list.appendChild(
            el(
              'div',
              { className: 'list-row', style: 'padding-left: 0; padding-right: 0;' },
              el(
                'div',
                { className: 'list-row-main' },
                el('strong', {}, `${sch.medicineName}${sch.strength ? ' ' + sch.strength : ''}`),
                el(
                  'div',
                  { className: 'meta-line' },
                  el('span', { className: 'mono' }, sch.time),
                  el('span', { className: 'meta-sep' }, '·'),
                  el('span', {}, sch.dose),
                  sch.mealInstructions ? el('span', { className: 'meta-sep' }, '·') : null,
                  sch.mealInstructions ? el('span', {}, sch.mealInstructions) : null
                )
              ),
              el(
                'a',
                { className: 'btn btn-secondary btn-sm', href: routeHref('/medicines') },
                t(lang, 'navMedicines')
              )
            )
          );
        }
        linkedSection.appendChild(list);
      }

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
                el('span', {}, t(lang, 'typePrescription')),
                el('span', { className: 'meta-sep' }, '·'),
                el('span', { className: 'mono' }, formatDateLocalized(doc.documentDate, lang)),
                doc.doctorName ? el('span', { className: 'meta-sep' }, '·') : null,
                doc.doctorName ? el('span', {}, doc.doctorName) : null,
                doc.facility ? el('span', { className: 'meta-sep' }, '·') : null,
                doc.facility ? el('span', {}, doc.facility) : null
              )
            ),
            el(
              'div',
              { className: 'page-actions' },
              !isReadOnly && res.proposals.length > 0
                ? el('a', { className: 'btn btn-primary btn-sm', href: routeHref(`/prescriptions/${doc.id}/schedules`) }, t(lang, 'rxReviewProposalsBtn'))
                : el('a', { className: 'btn btn-secondary btn-sm', href: routeHref('/medicines') }, t(lang, 'navMedicines')),
              el('a', { className: 'btn btn-secondary btn-sm', href: routeHref('/documents') }, t(lang, 'actionBack')),
              isReadOnly ? null : renameDocumentButton(lang, activeMember.id, doc, () => load()),
              isReadOnly ? null : deleteDocumentButton(lang, activeMember.id, doc, () => navigate('/documents'))
            )
          ),
          renderDocumentHero(lang, activeMember.id, doc, SOMOY_API.getEphemeralPreview(doc.id)),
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
                    el('th', {}, t(lang, 'rxFieldName')),
                    el('th', {}, t(lang, 'rxFieldDose')),
                    el('th', {}, t(lang, 'rxFieldFreq')),
                    el('th', {}, t(lang, 'rxFieldTod')),
                    el('th', {}, t(lang, 'rxFieldMeal')),
                    el('th', {}, t(lang, 'rxFieldDuration'))
                  )
                ),
                tbody
              )
            )
          ),
          linkedSection,
          doc.notes ? el('div', { className: 'sheet' }, el('p', {}, doc.notes)) : null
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
