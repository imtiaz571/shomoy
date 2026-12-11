import { copy, member, profilePath, request } from './client.js';
import { getDhakaToday, validateUploadFile } from '../lib/utils.js';

const previews = new Map();
const drafts = new Map();
const uploads = new WeakMap();
const reportPath = (id, docId = '') =>
  `${profilePath(id)}/reports${docId ? '/' + encodeURIComponent(docId) : ''}`;

function reportRow(line, index) {
  const value = line.value || '';
  const match = value.trim().match(/^([<>≤≥~+−-]?\s*[\d০-৯]+(?:[.,][\d০-৯]+)*)\s+(\S.*)$/u);
  return {
    id: String(index), testName: line.label || '', result: match?.[1] || value,
    unit: match?.[2] || '', referenceRange: line.detail || '',
  };
}

const STRENGTH = /\d\s*(mg|mcg|µg|μg|g|ml|iu|%|মি\.?গ্রা)/i;
const UNCERTAIN_FIELDS = {
  label: 'name', value: 'strength', dosage: 'prescribedDose', detail: 'frequency',
  meal_instruction: 'mealInstructions', duration: 'duration',
};

function prescriptionRow(line, index) {
  // Gemini readings (they carry a confidence) always put the strength in value, even "500" without a unit.
  const isStrength = Boolean(line.value) && line.value !== line.dosage
    && (Boolean(line.confidence) || Boolean(line.dosage) || STRENGTH.test(line.value));
  return {
    id: String(index), name: line.label || '', strength: isStrength ? line.value : '',
    prescribedDose: line.dosage || (isStrength ? '' : line.value || ''), frequency: line.detail || '',
    mealInstructions: line.meal_instruction || '', duration: line.duration || '',
    notes: line.special_instruction || '', timeOfDay: '',
    uncertainFields: [...new Set([...(line.uncertain_fields || []), ...(line.name_uncertain ? ['label'] : [])])]
      .map(field => UNCERTAIN_FIELDS[field]).filter(Boolean),
    asWritten: line.name_as_written || '', confidence: line.confidence || '',
  };
}

const blankLine = { label: '', value: '' };

function documentFrom(record, id, extraction) {
  const confirmed = record.status === 'confirmed';
  const current = confirmed ? record.review : extraction;
  const lines = current?.lines?.length ? current.lines : confirmed ? [] : [blankLine];
  const localized = record.kind === 'prescription'
    ? copy('প্রেসক্রিপশন', 'Prescription') : copy('রিপোর্ট', 'Report');
  return {
    id: record.id, memberId: id, type: record.kind, status: confirmed ? 'confirmed' : 'draft',
    title: record.filename || localized, sourceFileName: record.filename, facility: '', notes: '',
    documentDate: current?.recorded_on || record.uploaded_on || getDhakaToday(),
    doctorName: current?.doctor || '', results: record.kind === 'report' ? lines.map(reportRow) : [],
    medicines: record.kind === 'prescription' ? lines.map(prescriptionRow) : [],
    readText: confirmed ? '' : (current?.text || ''), readProvider: current?.provider || '',
    contentType: record.content_type || '', hasThumbnail: Boolean(record.has_thumbnail),
    thumbnailSize: Array.isArray(record.thumbnail_size) && record.thumbnail_size.length === 2 ? record.thumbnail_size : null,
    uploadedOn: record.uploaded_on || '',
  };
}

function withServerFields(draft, base) {
  return draft ? {
    ...draft, title: base.title, sourceFileName: base.sourceFileName, contentType: base.contentType,
    hasThumbnail: base.hasThumbnail, thumbnailSize: base.thumbnailSize, uploadedOn: base.uploadedOn,
  } : base;
}

const thumbnails = new Map(); // docId -> Promise<string|null>
const thumbnailQueue = [];
let thumbnailsLoading = 0;
function limitThumbnail(task) {
  return new Promise((resolve, reject) => {
    const run = () => {
      thumbnailsLoading++;
      task().then(resolve, reject).finally(() => { thumbnailsLoading--; thumbnailQueue.shift()?.(); });
    };
    if (thumbnailsLoading < 4) run(); else thumbnailQueue.push(run);
  });
}

const pdfThumbnailsTried = new Set();
async function ensurePdfThumbnail(id, record, file) {
  if (record.content_type !== 'application/pdf' || record.has_thumbnail || pdfThumbnailsTried.has(record.id)) return;
  if (member(id).role !== 'owner') return;
  pdfThumbnailsTried.add(record.id);
  const { pdfThumbnail } = await import('../lib/report-ocr.mjs');
  const png = await pdfThumbnail(file);
  if (!png || png.size > 512 * 1024) return;
  await request(`${reportPath(id, record.id)}/thumbnail`, { method: 'PUT', body: png });
  documents.clearThumbnail(record.id);
}

async function readOriginal(path) {
  const parts = [];
  let part;
  do {
    part = await request(`${path}?offset=${parts.length * 4 * 1024 * 1024}`);
    parts.push(part);
  } while (part.size === 4 * 1024 * 1024);
  return new Blob(parts, { type: parts[0].type });
}

async function loadPreview(id, record) {
  if (previews.has(record.id)) return;
  let file;
  try {
    file = await readOriginal(reportPath(id, record.id));
  } catch (error) {
    if ([404, 503].includes(error.status)) return;
    throw error;
  }
  documents.setEphemeralPreview(record.id, {
    url: URL.createObjectURL(file), mimeType: file.type, fileName: record.filename, isObjectUrl: true,
  });
  ensurePdfThumbnail(id, record, file).catch(() => {});
}

async function readDocument(id, docId) {
  const { reports } = await request(`${profilePath(id)}?${new URLSearchParams({ record_id: docId })}`);
  const record = reports.find(item => item.id === docId);
  if (!record) throw new Error(copy('নথিটি পাওয়া যায়নি।', 'Document not found.'));
  let extraction;
  if (record.status === 'extracted') {
    try { extraction = await request(`${reportPath(id, docId)}/extract`); }
    catch (error) { if (error.status !== 404) throw error; }
  }
  return { record, document: withServerFields(drafts.get(docId), documentFrom(record, id, extraction)) };
}

async function extract(id, record, file, crop) {
  const path = reportPath(id, record.id);
  const isPdf = record.content_type === 'application/pdf';
  // The server reads reports and prescriptions with Gemini; the in-browser reader is only the
  // offline fallback for setups without a Gemini key.
  if (record.handwriting_available) {
    return request(`${path}/extract-handwriting`, { method: 'POST', body: !isPdf && crop ? crop : undefined });
  }
  const { readDocumentText } = await import('../lib/report-ocr.mjs');
  let source = new Blob([file], { type: record.content_type || file.type });
  if (crop && !isPdf) {
    const image = await createImageBitmap(source);
    try {
      const left = Math.floor(image.width * crop.left / 100);
      const top = Math.floor(image.height * crop.top / 100);
      const width = Math.ceil(image.width * crop.right / 100) - left;
      const height = Math.ceil(image.height * crop.bottom / 100) - top;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d').drawImage(image, left, top, width, height, 0, 0, width, height);
      source = await new Promise((resolve, reject) => canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error(copy('নির্বাচিত অংশ পড়া যায়নি।', 'The selected area could not be read.')));
      }, 'image/png'));
    } finally {
      image.close();
    }
  }
  const body = await readDocumentText(source);
  return body.text ? request(`${path}/extract`, { method: 'POST', body }) : null;
}

async function createDraft(id, kind, { file, readText, crop }) {
  if (!(file instanceof Blob)) {
    throw new Error(copy('প্রথমে মূল নথির PDF, JPEG বা PNG বেছে নিন।', 'Choose the original PDF, JPEG or PNG first.'));
  }
  if (!validateUploadFile(file).ok) {
    throw new Error(copy('৪ এমবি পর্যন্ত JPG, PNG বা PDF বেছে নিন।', 'Choose a JPG, PNG, or PDF up to 4 MB.'));
  }
  let record = uploads.get(file);
  if (record?.memberId !== id || record.kind !== kind) {
    const query = new URLSearchParams({ filename: file.name, kind });
    record = {
      ...await request(`${reportPath(id)}?${query}`, { method: 'POST', body: file }),
      kind, memberId: id, uploaded_on: getDhakaToday(),
    };
    uploads.set(file, record);
    ensurePdfThumbnail(id, record, file).catch(() => {});
  }
  const extracted = readText ? await extract(id, record, file, crop) : null;
  const doc = documentFrom(record, id, extracted);
  if (extracted) drafts.set(record.id, structuredClone(doc));
  return doc;
}

async function confirm(id, docId, document, lines) {
  await request(`${reportPath(id, docId)}/confirm`, {
    method: 'POST',
    body: {
      recorded_on: document.documentDate,
      doctor: document.doctorName || '',
      verified_against_original: true,
      lines,
    },
  });
  drafts.delete(docId);
}

export function filterDocuments(records, { query = '', type = 'all', status = 'all', sort = 'newest' } = {}) {
  const term = query.trim().toLowerCase();
  return records.filter(doc => type === 'all' || type === doc.type)
    .filter(doc => status === 'all' || status === doc.status)
    .filter(doc => [doc.title, doc.facility, doc.doctorName, doc.sourceFileName]
      .some(value => value?.toLowerCase().includes(term)))
    .sort((a, b) => (sort === 'oldest' ? 1 : -1) * a.documentDate.localeCompare(b.documentDate));
}

// Turns one assistant reply from the server into the lines, sources and links the chat shows.
function assistantAnswer(data, language) {
  return {
    lines: [data.general_information, data.message, ...data.entries.map(entry => {
      const heading = [entry.label, entry.value].filter(Boolean).join(': ');
      const dose = entry.dosage && entry.dosage !== entry.value
        ? `${language === 'bn' ? 'প্রেসক্রিপশনে লেখা ডোজ' : 'Recorded dose'}: ${entry.dosage}` : '';
      return [heading, dose, entry.detail, entry.meal_instruction, entry.duration, entry.comparison, entry.explanation]
        .filter(Boolean).join(' · ');
    }),
    ...data.doctor_questions].filter(Boolean),
    references: data.guidance_sources || [],
    citations: [...new Map(data.entries.map(entry => [entry.record_id, {
      docId: entry.record_id, type: entry.kind, title: entry.label, date: entry.recorded_on,
    }])).values()],
  };
}

export const documents = {
  clearPrivateData() {
    for (const key of previews.keys()) documents.clearEphemeralPreview(key);
    for (const key of [...thumbnails.keys()]) documents.clearThumbnail(key);
    pdfThumbnailsTried.clear();
    drafts.clear();
  },
  setEphemeralPreview(key, preview) {
    if (previews.get(key)?.url !== preview.url) documents.clearEphemeralPreview(key);
    previews.set(key, preview);
  },
  getEphemeralPreview(key) { return previews.get(key) || null; },
  clearEphemeralPreview(key) {
    const previous = previews.get(key);
    if (previous?.isObjectUrl) URL.revokeObjectURL(previous.url);
    previews.delete(key);
  },
  async listDocuments(id, { query = '', type = 'all', status = 'all', sort = 'newest', includeResults = false } = {}) {
    const path = includeResults ? profilePath(id) : `${profilePath(id)}?include_results=false`;
    const { reports } = await request(path);
    return documents.documentsFrom(id, reports, { query, type, status, sort });
  },
  documentsFrom(id, reports, filters = {}) {
    return filterDocuments(reports.map(record => withServerFields(drafts.get(record.id), documentFrom(record, id))), filters);
  },
  async getDocument(id, docId, { includePreview = true } = {}) {
    const { record, document } = await readDocument(id, docId);
    const [schedule] = await Promise.all([
      document.type === 'prescription' && document.status === 'confirmed'
        ? request(`${profilePath(id)}/medicine-schedule`) : null,
      includePreview ? loadPreview(id, record) : null,
    ]);
    const linkedSchedules = (schedule?.plans || []).filter(plan => plan.report_id === docId).map(plan => ({
      id: plan.id, medicineName: plan.label, time: plan.doses.map(dose => dose.at).join(', '), paused: !plan.active,
    }));
    const proposals = (schedule?.prescription_lines || [])
      .filter(line => line.report_id === docId && !line.proposal?.requires_special_schedule)
      .map(line => ({
        ...line, sourceMedicineId: String(line.line_index), medicineName: line.label, strength: line.dosage && line.value !== line.dosage ? line.value : '',
        dose: line.dosage || line.value, frequency: line.detail, mealInstructions: line.meal_instruction,
        durationLabel: line.duration, notes: line.special_instruction, startDate: getDhakaToday(),
        time: line.proposal?.doses?.map(dose => dose.at).join(', ') || '', timeAmbiguous: !line.proposal?.doses?.length,
        followMeals: Boolean(line.proposal?.meal_basis),
        proposedTime: line.proposal?.doses?.map(dose => dose.at).join(', ') || '',
        pattern: line.proposal?.pattern || '',
        durationDays: line.proposal?.ends_on
          ? Math.round((Date.parse(line.proposal.ends_on) - Date.parse(getDhakaToday())) / 86400000) + 1 : null, alreadyLinked: false,
      }));
    return { document, linkedSchedules, proposals };
  },
  async deleteDocument(id, docId) {
    await request(reportPath(id, docId), { method: 'DELETE' });
    drafts.delete(docId);
    documents.clearEphemeralPreview(docId);
    documents.clearThumbnail(docId);
  },
  getThumbnailUrl(id, docId) {
    let entry = thumbnails.get(docId);
    if (!entry) {
      entry = limitThumbnail(() => request(`${reportPath(id, docId)}/thumbnail`))
        .then(blob => (blob instanceof Blob && blob.size ? URL.createObjectURL(blob) : null),
          error => { if (error.status !== 404) thumbnails.delete(docId); return null; });
      thumbnails.set(docId, entry);
    }
    return entry;
  },
  clearThumbnail(docId) {
    const entry = thumbnails.get(docId);
    thumbnails.delete(docId);
    entry?.then(url => url && URL.revokeObjectURL(url));
  },
  async renameDocument(id, docId, filename) {
    const result = await request(reportPath(id, docId), { method: 'PATCH', body: { filename } });
    const draft = drafts.get(docId);
    if (draft) drafts.set(docId, { ...draft, title: result.filename, sourceFileName: result.filename });
    const preview = previews.get(docId);
    if (preview) preview.fileName = result.filename;
    return result.filename;
  },
  createReportDraft(id, options) { return createDraft(id, 'report', options); },
  createPrescriptionDraft(id, options) { return createDraft(id, 'prescription', options); },
  async retryPrescriptionRegion(id, docId, crop) {
    const { record } = await readDocument(id, docId);
    const file = await readOriginal(reportPath(id, docId));
    const data = await extract(id, record, file, crop);
    const updated = documentFrom(record, id, data);
    drafts.set(docId, updated);
    return updated;
  },
  async saveReportDraft(id, docId, document) { drafts.set(docId, structuredClone(document)); },
  async savePrescriptionDraft(id, docId, document) { drafts.set(docId, structuredClone(document)); },
  confirmReport(id, docId, document) {
    return confirm(id, docId, document, document.results.filter(row => row.testName.trim() && row.result.trim()).map(row => ({
      label: row.testName.trim(), value: [row.result.trim(), row.unit.trim()].filter(Boolean).join(' '),
      detail: row.referenceRange.trim(),
    })));
  },
  confirmPrescription(id, docId, document) {
    return confirm(id, docId, document, document.medicines.filter(row => row.name.trim()).map(row => ({
      label: row.name.trim(), value: row.strength.trim(),
      dosage: row.prescribedDose.trim(), detail: row.frequency.trim(), meal_instruction: row.mealInstructions.trim(),
      duration: row.duration.trim(), special_instruction: row.notes.trim(),
    })));
  },
  async getTimeline(id, { type = 'all', dateFrom = '', dateTo = '' } = {}) {
    const [timeline, allDocs] = await Promise.all([
      request(`${profilePath(id)}/timeline`), documents.listDocuments(id, { status: 'confirmed', includeResults: true }),
    ]);
    const byId = new Map(allDocs.map(doc => [doc.id, doc]));
    return {
      member: member(id),
      documents: timeline.documents.map(row => byId.get(row.id)).filter(Boolean)
        .filter(doc => (type === 'all' || doc.type === type)
          && (!dateFrom || doc.documentDate >= dateFrom) && (!dateTo || doc.documentDate <= dateTo)),
      metricSeries: timeline.series.map(series => ({
        key: `${series.label}|||${series.unit}`, testName: series.label, unit: series.unit,
        points: series.points.map(point => ({
          docId: point.record_id, docTitle: byId.get(point.record_id)?.title || series.label,
          date: point.recorded_on, value: point.value, rawResult: point.result, unit: series.unit,
          referenceRange: '', rangeFlag: 'unknown',
        })),
      })),
    };
  },
  async queryAssistant(id, question, language, chatId = null) {
    const body = chatId ? { question, language, chat_id: chatId } : { question, language };
    const data = await request(`${profilePath(id)}/assistant`, { method: 'POST', body });
    return { answer: assistantAnswer(data, language), chat: data.chat };
  },
  async listAssistantChats(id) {
    const { chats } = await request(`${profilePath(id)}/assistant/chats`, { fresh: true });
    return chats;
  },
  async getAssistantChat(id, chatId) {
    const chat = await request(`${profilePath(id)}/assistant/chats/${encodeURIComponent(chatId)}`, { fresh: true });
    return {
      ...chat,
      messages: chat.messages.map(message => (message.role === 'user'
        ? { role: 'user', lines: [message.text] }
        : { role: 'assistant', ...assistantAnswer(message.reply, message.language) })),
    };
  },
  async deleteAssistantChat(id, chatId) {
    await request(`${profilePath(id)}/assistant/chats/${encodeURIComponent(chatId)}`, { method: 'DELETE' });
  },
};
