import { copy, member, profilePath, request } from './client.js';
import { getDhakaToday, getTimeOfDayFromClock, shiftIsoDate } from '../lib/utils.js';

const pathFor = id => `${profilePath(id)}/medicine-schedule`;
const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
const GROUP_BY_PERIOD = { morning: 'morning', noon: 'midday', evening: 'evening', night: 'night' };
const submissions = new Map();

export function formatSnoozeTime(until, lang) {
  return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', {
    timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(until));
}

function schedule(plan, time, slot = false) {
  return {
    id: slot ? `${plan.id}@${time}` : plan.id, medicineName: plan.label, strength: '',
    dose: plan.dosage || plan.value, time, timeOfDay: getTimeOfDayFromClock(time), mealInstructions: plan.meal_instruction,
    stockQuantity: plan.remaining, refillThreshold: plan.refill_at, refillDue: plan.refill_due,
    startDate: plan.starts_on, paused: !plan.active,
  };
}

function dosePath(id, slotId, action) {
  const [planId] = slotId.split('@');
  return `${pathFor(id)}/${encodeURIComponent(planId)}/${action}`;
}

function endDate(start, duration) {
  const days = Number(duration);
  if (!start || !Number.isInteger(days) || days < 1 || days > 366) {
    throw new Error(copy('শুরুর তারিখ ও ১–৩৬৬ দিনের মেয়াদ দিন।', 'Enter a start date and a duration of 1–366 days.'));
  }
  return shiftIsoDate(start, days - 1);
}

function stock(body) {
  return {
    doses_on_hand: body.stockQuantity === '' || body.stockQuantity == null ? null : Number(body.stockQuantity),
    refill_at: body.refillThreshold === '' || body.refillThreshold == null ? 3 : Number(body.refillThreshold),
  };
}

async function browserSubscribed(id) {
  if (!navigator.serviceWorker || window.Notification?.permission !== 'granted') return false;
  try {
    const registration = await navigator.serviceWorker.getRegistration('/assets/js/reminders-worker.js');
    const subscription = await registration?.pushManager?.getSubscription();
    if (!subscription) return false;
    const status = await request(`${profilePath(id)}/push`, { fresh: true });
    return status.endpoint === subscription.endpoint;
  } catch { return false; }
}

async function enablePush(id) {
  const unavailable = () => new Error(copy('এই ব্রাউজারে রিমাইন্ডার চালু করা যায়নি।', 'Reminders are unavailable in this browser.'));
  if (!navigator.serviceWorker || !window.PushManager || !window.Notification) throw unavailable();
  if (await Notification.requestPermission() !== 'granted') {
    throw new Error(copy('বিজ্ঞপ্তির অনুমতি দিন।', 'Allow notifications in browser settings to enable reminders.'));
  }
  const { public_key: encoded } = await request(`${profilePath(id)}/push`, { fresh: true });
  if (!encoded) throw unavailable();
  const key = Uint8Array.from(atob(encoded.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
  const registration = await navigator.serviceWorker.register('/assets/js/reminders-worker.js');
  if (!registration.active) {
    const worker = registration.installing || registration.waiting;
    if (!worker) throw new Error(copy('রিমাইন্ডার চালু হয়নি।', 'Reminders could not start.'));
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => finish(new Error(copy('রিমাইন্ডার চালু হয়নি।', 'Reminders could not start.'))), 10000);
      function finish(error) {
        clearTimeout(timeout);
        worker.removeEventListener('statechange', checkState);
        if (error) reject(error);
        else resolve();
      }
      function checkState() {
        if (worker.state === 'activated') finish();
        if (worker.state === 'redundant') finish(new Error(copy('রিমাইন্ডার চালু হয়নি।', 'Reminders could not start.')));
      }
      worker.addEventListener('statechange', checkState);
      checkState();
    });
  }
  const subscription = await registration.pushManager.getSubscription() || await registration.pushManager.subscribe({
    userVisibleOnly: true, applicationServerKey: key,
  });
  const result = await request(`${profilePath(id)}/push`, { method: 'PUT', body: subscription.toJSON() });
  if (!result.subscribed) throw unavailable();
}

export const medicines = {
  async getMedicinesView(id, date = getDhakaToday(), { includeHistory = true, fresh = false } = {}) {
    const profile = member(id);
    const query = new URLSearchParams({ on: date });
    if (includeHistory) query.set('include_daily_history', 'true');
    const [today, calendar] = await Promise.all([
      request(`${pathFor(id)}?${query}`, { fresh }),
      !window.somoyAndroid && includeHistory && profile.role === 'owner' ? request(`${profilePath(id)}/calendar`) : {},
    ]);
    const view = medicines.medicinesViewFrom(id, date, today, calendar);
    if (!window.somoyAndroid && includeHistory && profile.role === 'owner') {
      view.settings.remindersEnabled = Boolean(today.reminders_enabled && await browserSubscribed(id));
    }
    return view;
  },
  medicinesViewFrom(id, date, today, calendar = {}) {
    const profile = member(id);
    const groups = { morning: [], midday: [], evening: [], night: [] };
    const schedules = today.plans.map(plan => schedule(plan, plan.doses.map(dose => dose.at).join(', ')));
    for (const plan of today.plans) {
      for (const dose of plan.doses) {
        const item = schedule(plan, dose.at, true);
        const status = dose.status;
        const log = ['taken', 'skipped', 'missed'].includes(status) ? { status } : null;
        const snoozedUntil = dose.snoozed_until || null;
        groups[GROUP_BY_PERIOD[dose.period] || getTimeOfDayFromClock(dose.at)].push({ schedule: item, log, snoozedUntil, upcoming: status === 'upcoming' });
      }
    }
    for (const group of Object.values(groups)) group.sort((a, b) => a.schedule.time.localeCompare(b.schedule.time));
    return {
      member: profile, selectedDate: date, groups, schedules,
      history: today.daily_history || [],
      settings: {
        remindersEnabled: window.somoyAndroid?.enabled(id) ?? today.reminders_enabled, calendarAvailable: calendar.available,
        calendarConnected: Boolean(calendar.connected), calendarLastSyncedAt: null, calendarSyncedCount: 0,
        routine: today.routine || null,
      },
    };
  },
  async createManualSchedule(id, payload) {
    const { medicineName, strength, dose, time, startDate, durationDays, mealInstructions } = payload;
    const body = {
      label: [medicineName.trim(), strength.trim()].filter(Boolean).join(' '),
      dosage: dose.trim(), meal_instruction: mealInstructions.trim(),
      times: [time], starts_on: startDate, ends_on: endDate(startDate, durationDays), verified_times: true,
    };
    if (!body.dosage || !clock.test(time)) {
      throw new Error(copy('মূল নির্দেশনা দেখে ডোজ ও সময় দিন।', 'Enter the dose and time from the original instructions.'));
    }
    const key = JSON.stringify([id, body]);
    if (!submissions.has(key)) submissions.set(key, crypto.randomUUID());
    const result = await request(`${pathFor(id)}/manual`, {
      method: 'POST', body: { ...body, submission_id: submissions.get(key) },
    });
    const supply = stock(payload);
    if (supply.doses_on_hand !== null || supply.refill_at !== 3) {
      await medicines.updateScheduleStock(id, result.id, payload);
    }
    submissions.delete(key);
    return result;
  },
  async activateSchedules(id, prescriptionId, proposals) {
    const bodies = proposals.map(item => {
      const times = item.time.split(',').map(value => value.trim());
      if (!times.every(time => clock.test(time)) || new Set(times).size !== times.length) {
        throw new Error(copy('প্রতিটি ডোজের জন্য আলাদা সময় দিন।', 'Enter a distinct time for each dose.'));
      }
      return {
        report_id: prescriptionId, line_index: item.line_index, source_version: item.source_version,
        times, starts_on: item.startDate, ends_on: endDate(item.startDate, item.durationDays), verified_times: true,
        follow_meals: Boolean(item.followMeals)
          && item.time.replace(/\s/g, '') === (item.proposedTime || '').replace(/\s/g, ''),
      };
    });
    const created = [];
    for (const body of bodies) created.push(await request(pathFor(id), { method: 'POST', body }));
    return { created };
  },
  async logDose(id, slotId, on, status) {
    await request(dosePath(id, slotId, 'dose'), { method: 'POST', body: { on, at: slotId.split('@')[1], status } });
  },
  async snoozeDose(id, slotId, on) {
    const result = await request(dosePath(id, slotId, 'snooze'), { method: 'POST', body: { on, at: slotId.split('@')[1] } });
    return { snoozedUntil: result.snoozed_until };
  },
  async updateMealTimes(id, { breakfast, lunch, snack, dinner }) {
    const { routine } = await request(pathFor(id));
    await request(`${profilePath(id)}/routine`, {
      method: 'PUT', body: { ...routine, breakfast, lunch, snack, dinner },
    });
  },
  async stopSchedule(id, planId) {
    return request(dosePath(id, planId, 'stop'), { method: 'POST' });
  },
  async updateScheduleStock(id, planId, payload) {
    return request(dosePath(id, planId, 'supply'), { method: 'POST', body: stock(payload) });
  },
  async updateReminderSettings(id, { remindersEnabled, calendarAction }) {
    if (window.somoyAndroid) {
      if (typeof remindersEnabled === 'boolean') await window.somoyAndroid.set(id, remindersEnabled);
      return;
    }
    const path = profilePath(id);
    if (typeof remindersEnabled === 'boolean') {
      if (remindersEnabled) return enablePush(id);
      const { routine } = await request(pathFor(id), { fresh: true });
      await request(`${path}/routine`, { method: 'PUT', body: { ...routine, reminders: false } });
    } else if (calendarAction === 'connect') {
      const { url } = await request(`${path}/calendar/connect`, { method: 'POST' });
      location.assign(url);
    } else if (calendarAction === 'sync') {
      const result = await request(`${path}/calendar/sync`, { method: 'POST' });
      if (!result.synced) throw new Error(copy('ক্যালেন্ডার সিঙ্ক সম্পন্ন হয়নি।', 'Calendar sync could not finish.'));
    } else if (calendarAction === 'disconnect') {
      await request(`${path}/calendar`, { method: 'DELETE' });
    }
  },
};
