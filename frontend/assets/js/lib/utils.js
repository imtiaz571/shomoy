/**
 * SHOMOY Pure Utilities
 * Asia/Dhaka calendar dates, safe DOM construction, reference range parsing, and validation.
 */

import { t } from '../i18n/index.js';

export const DHAKA_TZ = 'Asia/Dhaka';

/**
 * Returns today's calendar date (YYYY-MM-DD) in Asia/Dhaka timezone.
 * @param {Date} [date]
 * @returns {string}
 */
export function getDhakaToday(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: DHAKA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

/**
 * Shifts a YYYY-MM-DD calendar date string by deltaDays safely in UTC calendar arithmetic.
 * @param {string} isoDate
 * @param {number} deltaDays
 * @returns {string}
 */
export function shiftIsoDate(isoDate, deltaDays) {
  const parts = String(isoDate || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return getDhakaToday();
  }
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns current local HH:MM time in Asia/Dhaka.
 * @param {Date} [date]
 * @returns {string}
 */
export function getDhakaNowTime(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: DHAKA_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return formatter.format(date);
}

/**
 * Formats a YYYY-MM-DD string cleanly in Bangla or English (Asia/Dhaka).
 * @param {string} isoDate
 * @param {'bn'|'en'} lang
 * @returns {string}
 */
export function formatDateLocalized(isoDate, lang = 'bn') {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return isoDate || '—';
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const locale = lang === 'bn' ? 'bn-BD' : 'en-GB';
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: DHAKA_TZ,
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(dt);
  } catch {
    return isoDate;
  }
}

/**
 * Parses a numeric value from a recorded result string.
 * Returns null if not a clean single finite number.
 * @param {string|number} raw
 * @returns {number|null}
 */
export function parseNumericValue(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/,/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

/**
 * Parses a printed reference range string into comparable numeric bounds.
 * Supports patterns like "4.0 - 5.6", "70–99", "< 200", "<= 130", "> 40", ">= 30".
 * Returns null when comparison cannot be reliably made.
 * @param {string} rangeStr
 * @returns {{ min: number|null, max: number|null, minInclusive: boolean, maxInclusive: boolean } | null}
 */
export function parseReferenceRange(rangeStr) {
  if (!rangeStr || typeof rangeStr !== 'string') return null;
  const normalized = rangeStr
    .trim()
    .replace(/–|—|to/gi, '-')
    .replace(/,/g, '')
    .replace(/\s+/g, ' ');

  // Pattern: min - max (optionally with trailing unit text)
  const betweenMatch = normalized.match(/^(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)(?:\s.*)?$/);
  if (betweenMatch) {
    const min = Number(betweenMatch[1]);
    const max = Number(betweenMatch[2]);
    if (Number.isFinite(min) && Number.isFinite(max) && min <= max) {
      return { min, max, minInclusive: true, maxInclusive: true };
    }
  }

  // Pattern: < max or <= max
  const upperMatch = normalized.match(/^(<=|<|≤)\s*(-?\d+(?:\.\d+)?)(?:\s.*)?$/);
  if (upperMatch) {
    const max = Number(upperMatch[2]);
    if (Number.isFinite(max)) {
      return {
        min: null,
        max,
        minInclusive: true,
        maxInclusive: upperMatch[1] !== '<',
      };
    }
  }

  // Pattern: > min or >= min
  const lowerMatch = normalized.match(/^(>=|>|≥)\s*(-?\d+(?:\.\d+)?)(?:\s.*)?$/);
  if (lowerMatch) {
    const min = Number(lowerMatch[2]);
    if (Number.isFinite(min)) {
      return {
        min,
        max: null,
        minInclusive: lowerMatch[1] !== '>',
        maxInclusive: true,
      };
    }
  }

  return null;
}

/**
 * Evaluates a confirmed result against its confirmed printed reference range.
 * Never infers a diagnosis; only flags 'high', 'low', 'within', or 'unavailable'.
 * @param {string|number} resultValue
 * @param {string} referenceRange
 * @returns {'high'|'low'|'within'|'unavailable'}
 */
export function evaluateReferenceRange(resultValue, referenceRange) {
  const numeric = parseNumericValue(resultValue);
  if (numeric === null) return 'unavailable';
  const bounds = parseReferenceRange(referenceRange);
  if (!bounds) return 'unavailable';

  if (bounds.min !== null) {
    if (bounds.minInclusive ? numeric < bounds.min : numeric <= bounds.min) {
      return 'low';
    }
  }
  if (bounds.max !== null) {
    if (bounds.maxInclusive ? numeric > bounds.max : numeric >= bounds.max) {
      return 'high';
    }
  }
  return 'within';
}

/**
 * Classifies a 24h HH:MM time into SHOMOY time-of-day slot.
 * @param {string} timeStr
 * @returns {'morning'|'midday'|'evening'|'night'}
 */
export function getTimeOfDayFromClock(timeStr) {
  const match = String(timeStr || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return 'morning';
  const hour = Number(match[1]);
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'midday';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

/**
 * Adds minutes to an HH:MM string for the snooze display.
 * @param {string} timeStr
 * @param {number} minutesToAdd
 * @returns {string}
 */
export function addMinutesToClock(timeStr, minutesToAdd) {
  const match = String(timeStr || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return timeStr || '08:00';
  const total = (Number(match[1]) * 60 + Number(match[2]) + minutesToAdd + 1440) % 1440;
  const hh = String(Math.floor(total / 60)).padStart(2, '0');
  const mm = String(total % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Generates a stable unique ID with prefix.
 * @param {string} prefix
 * @returns {string}
 */
export function createId(prefix) {
  const rand = Math.random().toString(36).slice(2, 7);
  const ts = Date.now().toString(36).slice(-4);
  return `${prefix}_${ts}${rand}`;
}

/**
 * Deep clones plain JSON-serializable objects safely.
 * @template T
 * @param {T} obj
 * @returns {T}
 */
export function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

/**
 * Safe DOM element builder — ALWAYS uses textContent for strings to guarantee
 * user-entered content is rendered strictly as text (never raw HTML injection).
 * @param {string} tag
 * @param {Record<string, any>} [props]
 * @param {...any} children
 * @returns {HTMLElement}
 */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  if (props) {
    for (const [key, val] of Object.entries(props)) {
      if (val === undefined || val === null || val === false) continue;
      if (key === 'className') {
        node.className = String(val);
      } else if (key === 'dataset' && typeof val === 'object') {
        for (const [dKey, dVal] of Object.entries(val)) {
          if (dVal !== undefined && dVal !== null) {
            node.dataset[dKey] = String(dVal);
          }
        }
      } else if (key.startsWith('on') && typeof val === 'function') {
        node.addEventListener(key.slice(2).toLowerCase(), val);
      } else if (key === 'value' && ('value' in node)) {
        /** @type {any} */ (node).value = String(val);
      } else if (key === 'checked' && ('checked' in node)) {
        /** @type {any} */ (node).checked = Boolean(val);
      } else if (key === 'disabled' && ('disabled' in node)) {
        /** @type {any} */ (node).disabled = Boolean(val);
      } else if (val === true) {
        node.setAttribute(key, '');
      } else {
        node.setAttribute(key, String(val));
      }
    }
  }
  appendChildren(node, children);
  return node;
}

/**
 * @param {Node} parent
 * @param {any[]} children
 */
function appendChildren(parent, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) {
      appendChildren(parent, child);
    } else if (child instanceof Node) {
      parent.appendChild(child);
    } else {
      parent.appendChild(document.createTextNode(String(child)));
    }
  }
}

/**
 * Validates uploaded file type and size (JPG, PNG, PDF up to 4 MB).
 * @param {File} file
 * @returns {{ ok: boolean, reason?: 'type'|'size' }}
 */
export function validateUploadFile(file) {
  if (!file) return { ok: false, reason: 'type' };
  const allowedTypes = ['image/jpeg', 'image/png', 'application/pdf'];
  const name = (file.name || '').toLowerCase();
  const hasAllowedExt = name.endsWith('.jpg') || name.endsWith('.jpeg') || name.endsWith('.png') || name.endsWith('.pdf');
  if (!allowedTypes.includes(file.type) && !hasAllowedExt) {
    return { ok: false, reason: 'type' };
  }
  if (file.size > 4 * 1024 * 1024) {
    return { ok: false, reason: 'size' };
  }
  return { ok: true };
}

// Keep in step with DOSE_PATTERN_RE in backend/app/services/prescription_service.py.
const DOSE_PART = String.raw`(?:\d(?:\.\d)?|\d/[2-4]|½|¼|¾)`;
const DOSE_SEP = String.raw`[+\-–—‐−]`;
const COURSE_UNIT = String.raw`\s*(?:days?|d|weeks?|wks?|w|months?|mths?|mo|দিন|সপ্তাহ|মাস)(?![a-z])`;
const DOSE_PATTERN = new RegExp(
  String.raw`(?<![\d/.+\-])(${DOSE_PART})\s*(${DOSE_SEP})\s*(${DOSE_PART})\s*\2\s*(${DOSE_PART})`
  + String.raw`(?:\s*\2\s*(${DOSE_PART})(?![\d/.]|${COURSE_UNIT}))?`
  + String.raw`(?![\d/.]|\s*${DOSE_SEP}\s*(?!\d+(?:\.\d+)?${COURSE_UNIT})\d)`,
  'gi',
);
const DOSE_SLOT_KEYS = {
  3: ['slotMorning', 'slotLunch', 'slotNight'],
  4: ['slotMorning', 'slotLunch', 'slotEvening', 'slotNight'],
};

function dosePartValue(part) {
  const text = part.replace('½', '0.5').replace('¼', '0.25').replace('¾', '0.75');
  if (text.includes('/')) {
    const [top, bottom] = text.split('/').map(Number);
    return bottom ? top / bottom : NaN;
  }
  return Number(text);
}

/**
 * Describes a morning+noon(+evening)+night dose pattern such as 1+0+1 ("Morning and night").
 * Returns '' when the text is not exactly one valid pattern.
 * @param {string} text
 * @param {'bn'|'en'} lang
 * @returns {string}
 */
export function describeDosePattern(text, lang) {
  const normalized = String(text || '').replace(/[০-৯]/g, digit => '০১২৩৪৫৬৭৮৯'.indexOf(digit));
  const matches = [...normalized.matchAll(DOSE_PATTERN)];
  if (matches.length !== 1) return '';
  const parts = [matches[0][1], matches[0][3], matches[0][4], matches[0][5]].filter(part => part !== undefined);
  const amounts = parts.map(dosePartValue);
  if (amounts.some(amount => Number.isNaN(amount) || amount > 4) || !amounts.some(amount => amount > 0)) return '';
  const names = DOSE_SLOT_KEYS[amounts.length].filter((_, index) => amounts[index] > 0).map(key => t(lang, key))
    .map((name, index) => (index && lang === 'en' ? name.toLowerCase() : name));
  const join = ` ${t(lang, 'doseSlotsJoin')} `;
  return names.length > 1 ? names.slice(0, -1).join(', ') + join + names.at(-1) : names[0];
}
