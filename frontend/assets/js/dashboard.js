const editor = document.querySelector("#editor");
document.documentElement.dataset.theme = localStorage.getItem("somoy_theme") || "light";
document.querySelector("#add").onclick = () => {
  document.querySelector("#save-error").textContent = "";
  editor.showModal();
};
document.querySelector("#cancel").onclick = () => editor.close();
const statusLine = document.querySelector("#status");
const members = document.querySelector("#members");
const form = document.querySelector("#member-form");

function signOut() {
  SOMOY_API.clearSession();
  location.replace("index.php");
}

function showError(error) {
  if (error.status === 401 || error.status === 403) return signOut();
  (editor.open ? document.querySelector("#save-error") : statusLine).textContent = error.message;
}

async function loadMemberSummaries(profiles) {
  await Promise.allSettled(profiles.map(async profile => {
    const summaryEl = document.querySelector(`[data-member-summary="${profile.id}"]`);
    if (!summaryEl) return;
    try {
      const meds = await SOMOY_API.request(`/api/profiles/${encodeURIComponent(profile.id)}/medicines`);
      const adh = meds.adherence;
      const parts = [];
      if (adh && adh.total > 0) {
        parts.push(`Today: ${adh.taken}/${adh.total} doses taken (${adh.rate_percent}%)`);
      } else if (meds.prescriptions?.length) {
        parts.push(`${meds.prescriptions.length} confirmed prescription(s)`);
      } else {
        parts.push("No active medicine schedule");
      }
      const dueCount = (meds.reminders || []).filter(r => r.state === "due_now" || r.state === "overdue").length;
      if (dueCount > 0) parts.push(`${dueCount} reminder(s) due`);
      if (meds.refill_alerts?.length) parts.push(`${meds.refill_alerts.length} refill alert(s)`);
      summaryEl.textContent = parts.join(" · ");
    } catch {
      summaryEl.textContent = "";
    }
  }));
}

async function loadMembers() {
  try {
    const profiles = await SOMOY_API.request("/api/profiles");
    members.replaceChildren(...profiles.map(profile => {
      const item = document.createElement("li");
      item.className = "card";
      const initials = document.createElement("span");
      initials.className = "member-initials";
      initials.setAttribute("aria-hidden", "true");
      initials.textContent = profile.name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join("").toLocaleUpperCase();
      const heading = document.createElement("h2");
      heading.textContent = profile.name;
      const summary = document.createElement("p");
      summary.className = "member-summary";
      summary.dataset.memberSummary = profile.id;
      const actions = document.createElement("div");
      actions.className = "member-actions";
      const link = document.createElement("a");
      link.href = "profile.php?id=" + encodeURIComponent(profile.id);
      link.className = "quiet";
      link.textContent = "Open records";
      link.setAttribute("aria-label", "Open records for " + profile.name);
      const medsLink = document.createElement("a");
      medsLink.href = "medicines.php?id=" + encodeURIComponent(profile.id);
      medsLink.className = "quiet";
      medsLink.textContent = "Medicines";
      medsLink.setAttribute("aria-label", "Open medicines for " + profile.name);
      actions.append(link, medsLink);
      item.append(initials, heading, summary, actions);
      return item;
    }));
    statusLine.textContent = profiles.length ? "" : "Add your first family member to get started.";
    void loadMemberSummaries(profiles);
  } catch (error) {
    showError(error);
  }
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  const button = form.querySelector("[type=submit]");
  button.disabled = true;
  try {
    await SOMOY_API.request("/api/profiles", {
      method: "POST", body: JSON.stringify({name: form.elements.member.value.trim()})
    });
    form.reset();
    editor.close();
    await loadMembers();
  } catch (error) {
    showError(error);
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#logout").addEventListener("click", signOut);
if (SOMOY_API.getToken()) loadMembers();
else signOut();
