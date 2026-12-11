self.addEventListener("push", event => {
  if (!event.data) return;
  const payload = event.data.json();
  const view = {action: "view", title: "দেখুন · View"};
  const actions = payload.action_token ? [
    {action: "taken", title: "খেয়েছি · Taken"}, {action: "snooze", title: "পরে · Snooze"},
    {action: "skipped", title: "বাদ · Skip"}, view,
  ] : [view];
  event.waitUntil(self.registration.showNotification(payload.title, {
    body: payload.body, tag: payload.tag, data: payload, actions,
  }));
});

self.addEventListener("notificationclick", event => {
  const {action, notification} = event;
  const data = notification.data;
  notification.close();
  event.waitUntil((async () => {
    if (data.action_token && ["taken", "snooze", "skipped"].includes(action)) {
      try {
        const response = await fetch("/api/reminders/dose-action", {method: "POST",
          headers: {"Content-Type": "application/json"}, body: JSON.stringify({token: data.action_token, action})});
        if (response.ok) return;
      } catch { /* Open the signed-in schedule if the action could not be saved. */ }
    }
    const viewPrescription = action === "view" && data.report_id && data.report_id !== "None";
    const path = viewPrescription ? "/documents" : "/medicines";
    const query = new URLSearchParams({id: data.profile_id});
    if (viewPrescription) query.set("record", data.report_id);
    await self.clients.openWindow(`${path}?${query}`);
  })());
});
