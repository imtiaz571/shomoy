function medicineSchedule() {
  const endpoint = apiPath + "/medicine-schedule";
  const canEdit = profile.access !== "viewer";
  const reminder = node("p", "", content);
  reminder.setAttribute("role", "status");
  reminder.className = "medicine-reminder";
  const notificationButton = node("button", "Enable browser notifications", content);
  notificationButton.type = "button";
  notificationButton.className = "quiet";
  const notificationStatus = node("p", "", content);
  notificationStatus.setAttribute("role", "status");
  const stats = node("p");
  const dateInput = field(content, "Schedule date (Dhaka time)", "date", "", true);
  const daily = node("section");
  daily.className = "medicine-plans";
  const setup = node("section");
  let selectedDay = "";
  let requestId = 0;
  let foregroundRefresh = false;
  let noticeText = "";

  function updateNotificationControl() {
    if (!("Notification" in window)) {
      notificationButton.hidden = true;
      notificationStatus.textContent = "Browser notifications are not supported here.";
      return;
    }
    if (Notification.permission === "granted") {
      notificationButton.hidden = true;
      notificationStatus.textContent = "Browser reminders are enabled on this device. Keep this page open to receive them.";
    } else if (Notification.permission === "denied") {
      notificationButton.hidden = true;
      notificationStatus.textContent = "Browser reminders are blocked. Allow notifications for SOMOY in your browser settings.";
    } else {
      notificationButton.hidden = false;
      notificationStatus.textContent = "Enable browser notifications to get dose reminders while this page is open.";
    }
  }

  function notifyDueDoses(data) {
    if (!("Notification" in window) || Notification.permission !== "granted" || data.on !== data.today) return;

    const storageKey = `somoy_notified_doses_${profile.id}`;
    let notified = new Set();
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (saved?.date === data.today && Array.isArray(saved.doses)) notified = new Set(saved.doses);
    } catch (error) {
      notificationStatus.textContent = "Could not load browser reminder history. Reminders may repeat after a reload.";
    }

    let changed = false;
    for (const plan of data.plans) {
      for (const dose of plan.doses) {
        const key = `${plan.id}:${data.today}:${dose.at}`;
        if (dose.status !== "due" || notified.has(key)) continue;
        try {
          const alert = new Notification("SOMOY medicine reminder", {
            body: "A scheduled dose is due. Open SOMOY to view details.",
            tag: `somoy-dose-${key}`,
          });
          alert.onclick = () => {
            window.focus();
            alert.close();
          };
          notified.add(key);
          changed = true;
        } catch (error) {
          notificationStatus.textContent = "Could not show a browser reminder. Check this site's notification permission.";
          return;
        }
      }
    }
    if (changed) {
      try {
        localStorage.setItem(storageKey, JSON.stringify({date: data.today, doses: [...notified]}));
      } catch (error) {
        notificationStatus.textContent = "Browser reminder history could not be saved. Reminders may repeat after a reload.";
      }
    }
  }

  notificationButton.onclick = async () => {
    notificationButton.disabled = true;
    try {
      await Notification.requestPermission();
      updateNotificationControl();
      if (Notification.permission === "granted") await refresh();
    } catch (error) {
      notificationStatus.textContent = "Could not enable browser reminders. Check your browser settings and try again.";
    } finally {
      notificationButton.disabled = false;
      updateNotificationControl();
    }
  };
  updateNotificationControl();

  async function change(path, body, button) {
    button.disabled = true;
    notice.textContent = "";
    try {
      await SOMOY_API.request(endpoint + path, {method: "POST", ...(body && {body: JSON.stringify(body)})});
      await refresh();
    } catch (error) { fail(error); }
    finally { button.disabled = false; }
  }

  function button(parent, text, handler, style = "quiet") {
    const control = node("button", text, parent);
    control.type = "button";
    control.className = style;
    control.onclick = () => handler(control);
    return control;
  }

  function supplyFields(form, remaining = null, limit = 3) {
    const stock = field(form, "Doses on hand (optional)", "number", remaining === null ? "" : String(remaining), false);
    const threshold = field(form, "Refill alert at this many doses", "number", String(limit), true);
    for (const input of [stock, threshold]) {
      input.min = 0;
      input.max = 10000;
      input.step = 1;
    }
    return () => ({doses_on_hand: stock.value === "" ? null : Number(stock.value), refill_at: Number(threshold.value)});
  }

  function renderPlans(data) {
    daily.replaceChildren();
    node("h2", "Daily schedule", daily);
    if (!data.plans.length) node("p", "No medicine schedules yet.", daily);
    for (const plan of data.plans) {
      const card = node("article", undefined, daily);
      node("h3", plan.label, card);
      node("p", [plan.value, plan.detail, plan.meal_instruction].filter(Boolean).join(" · "), card);
      node("p", `${plan.starts_on} to ${plan.ends_on} · Dhaka time`, card);
      link("Open confirmed prescription", url("report-view", plan.report_id), card);
      if (!plan.doses.length) node("p", "No doses scheduled on this date.", card);
      for (const dose of plan.doses) {
        const row = node("div", undefined, card);
        row.className = "dose-row";
        const labels = {taken: "Taken", missed: "Missed", skipped: "Skipped",
          due: data.on < data.today ? "Unlogged" : "Due", upcoming: "Upcoming"};
        node("strong", `${dose.at} · ${labels[dose.status]}`, row);
        if (canEdit && dose.status !== "upcoming") {
          const actions = node("div", undefined, row);
          actions.className = "button-row";
          for (const status of ["taken", "missed", "skipped"]) {
            if (status === dose.status) continue;
            const control = button(actions, `Mark ${status}`, target => change(`/${plan.id}/dose`, {
              on: data.on, at: dose.at, status,
            }, target));
            control.setAttribute("aria-label", `Mark ${plan.label} at ${dose.at} as ${status}`);
          }
        }
      }
      if (!plan.active) continue;
      if (plan.remaining !== null) {
        const count = `${plan.remaining} ${plan.remaining === 1 ? "dose" : "doses"} remaining`;
        const balance = node("p", plan.refill_due ? `Refill alert · ${count}` : count, card);
        if (plan.refill_due) balance.className = "medicine-reminder";
      }
      if (!canEdit) continue;
      const details = node("details", undefined, card);
      node("summary", "Update supply", details);
      const form = node("form", undefined, details);
      const supply = supplyFields(form, plan.remaining, plan.refill_at);
      const save = node("button", "Save supply", form);
      save.className = "quiet";
      form.onsubmit = event => { event.preventDefault(); change(`/${plan.id}/supply`, supply(), save); };
      button(card, "Stop schedule", target => {
        if (window.confirm(`Stop future reminders for ${plan.label}?`)) change(`/${plan.id}/stop`, null, target);
      });
    }
  }

  function renderSetup(data) {
    setup.replaceChildren();
    node("h2", "Schedule a confirmed medicine", setup);
    if (!data.prescription_lines.length) {
      node("p", "Confirmed prescription entries appear here when they can be scheduled.", setup);
      link("Review profile documents", url("profile"), setup);
      return;
    }
    const form = node("form", undefined, setup);
    const choice = node("select", undefined, node("label", "Confirmed medicine", form));
    data.prescription_lines.forEach((line, index) => choice.append(new Option(`${line.label} · ${line.recorded_on}`, index)));
    const original = node("p", undefined, form);
    const originalLink = link("Open confirmed prescription", "", form);
    function showSource() {
      const line = data.prescription_lines[Number(choice.value)];
      original.textContent = [line.value, line.detail, line.meal_instruction].filter(Boolean).join(" · ");
      originalLink.href = url("report-view", line.report_id);
    }
    choice.onchange = showSource;
    showSource();
    const starts = field(form, "Start date", "date", data.today, true);
    const ends = field(form, "End date", "date", "", true);
    starts.min = data.today;
    ends.min = data.today;
    starts.onchange = () => { ends.min = starts.value || data.today; };
    node("p", "Use actual times from the confirmed instructions. Daily schedules are for regular doses.", form);
    const times = node("div", undefined, form);
    const addTime = button(form, "Add another time", () => appendTime());
    function appendTime() {
      const group = node("div", undefined, times);
      group.className = "dose-time-field";
      field(group, "Time in Dhaka", "time", "", true);
      if (times.children.length > 1) {
        button(group, "Remove time", () => { group.remove(); addTime.disabled = false; });
      }
      addTime.disabled = times.children.length >= 8;
    }
    appendTime();
    const supply = supplyFields(form);
    const verified = field(form, "I checked these dates and times against the confirmed prescription.", "checkbox", "", true);
    const save = node("button", "Save daily schedule", form);
    save.className = "primary";
    save.disabled = true;
    verified.onchange = () => { save.disabled = !verified.checked; };
    form.onsubmit = event => {
      event.preventDefault();
      const line = data.prescription_lines[Number(choice.value)];
      change("", {
        report_id: line.report_id, line_index: line.line_index, source_version: line.source_version,
        starts_on: starts.value, ends_on: ends.value, verified_times: verified.checked,
        times: [...times.querySelectorAll("input")].map(input => input.value), ...supply(),
      }, save);
    };
  }

  async function refresh(background = false) {
    if (background && foregroundRefresh) return;
    if (!background) foregroundRefresh = true;
    const current = ++requestId;
    const suffix = selectedDay ? "?on=" + encodeURIComponent(selectedDay) : "";
    let data;
    try { data = await SOMOY_API.request(endpoint + suffix); }
    finally { if (!background && current === requestId) foregroundRefresh = false; }
    if (current !== requestId) return;
    const due = data.today_due;
    const newNotice = due ? `Medicine reminder · ${due} ${due === 1 ? "dose" : "doses"} due today` : "";
    if (newNotice !== noticeText) { reminder.textContent = newNotice; noticeText = newNotice; }
    notifyDueDoses(data);
    const {taken, due: expected, missed, skipped} = data.adherence;
    const progress = `Last 7 days · ${taken} of ${expected} due doses marked taken · ${missed} missed · ${skipped} skipped`;
    if (stats.textContent !== progress) stats.textContent = progress;
    if (!background || !daily.contains(document.activeElement)) {
      dateInput.value = data.on;
      renderPlans(data);
    }
    if (canEdit && !background) renderSetup(data);
  }

  dateInput.onchange = () => { selectedDay = dateInput.value; refresh().catch(fail); };
  node("p", canEdit ? "Keep this page open to receive in-app and optional browser reminders for this family member." : "Read-only view of this profile’s medication schedule.");
  function checkReminders() {
    if (!document.hidden || ("Notification" in window && Notification.permission === "granted")) refresh(true).catch(fail);
  }
  setInterval(checkReminders, 30000);
  document.addEventListener("visibilitychange", checkReminders);
  return refresh();
}
