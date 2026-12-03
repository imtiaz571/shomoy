const editor = document.querySelector("#editor");
const shareDialog = document.querySelector("#share-dialog");
const removeDialog = document.querySelector("#remove-dialog");
document.documentElement.dataset.theme = localStorage.getItem("somoy_theme") || "light";
document.querySelector("#add").onclick = () => editMember();
document.querySelector("#cancel").onclick = () => editor.close();
document.querySelector("#close-share").onclick = () => shareDialog.close();
document.querySelector("#cancel-remove").onclick = () => removeDialog.close();
const statusLine = document.querySelector("#status");
const members = document.querySelector("#members");
const form = document.querySelector("#member-form");
const shareForm = document.querySelector("#share-form");
const removeForm = document.querySelector("#remove-form");
const shareFeedback = document.querySelector("#share-feedback");
const removeFeedback = document.querySelector("#remove-feedback");
const reminderStatus = document.querySelector("#dashboard-reminders");
const archived = document.querySelector("#archived");
const archiveFeedback = document.querySelector("#archive-feedback");
const scheduleRows = new Map();
let editingMember;
let sharingMember;
let removingMember;

function signOut() {
  SOMOY_API.clearSession();
  location.replace(somoyPageUrl("index"));
}

function showError(error, feedback = statusLine) {
  if (error.status === 401 || error.status === 403) return signOut();
  feedback.textContent = error.message;
}

function profilePath(profile) {
  return "/api/profiles/" + encodeURIComponent(profile.id);
}

function action(title, name, click) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "quiet";
  button.textContent = title;
  button.setAttribute("aria-label", name);
  button.onclick = () => click(button);
  return button;
}

function editMember(profile) {
  editingMember = profile;
  form.reset();
  document.querySelector("#save-error").textContent = "";
  document.querySelector("#form-title").textContent = profile ? "Edit family member" : "Add a family member";
  form.elements.member.value = profile?.name || "";
  form.elements.relationship.value = profile?.relationship || "";
  form.elements.birth_date.value = profile?.date_of_birth || "";
  form.elements.gender.value = profile?.gender || "";
  editor.showModal();
}

function openRemove(profile) {
  removingMember = profile;
  document.querySelector("#remove-heading").textContent = `Remove ${profile.name}?`;
  removeFeedback.textContent = "";
  removeDialog.showModal();
}

async function loadViewers(profile) {
  const viewers = await SOMOY_API.request(profilePath(profile) + "/viewers");
  if (sharingMember !== profile || !shareDialog.open) return;
  const list = document.querySelector("#viewers");
  list.replaceChildren(...viewers.map(viewer => {
    const item = document.createElement("li");
    item.className = "profile-actions";
    const label = document.createElement("span");
    label.textContent = `${viewer.name} · ${viewer.account_id}`;
    item.append(label, action("Revoke", `Revoke access for ${viewer.name}`, async button => {
      button.disabled = true;
      try {
        await SOMOY_API.request(profilePath(profile) + "/viewers/" + encodeURIComponent(viewer.account_id), {method: "DELETE"});
        await loadViewers(profile);
        if (sharingMember === profile && shareDialog.open) shareFeedback.textContent = "Viewer access revoked.";
      } catch (error) { showError(error, shareFeedback); button.disabled = false; }
    }));
    return item;
  }));
  if (!viewers.length) {
    const item = document.createElement("li");
    item.textContent = "Only you have access.";
    list.append(item);
  }
}

function openSharing(profile) {
  sharingMember = profile;
  shareForm.reset();
  shareFeedback.textContent = "";
  document.querySelector("#share-heading").textContent = `Access to ${profile.name}’s profile`;
  document.querySelector("#viewers").replaceChildren();
  shareDialog.showModal();
  loadViewers(profile).catch(error => showError(error, shareFeedback));
}

function showRemoved(profiles) {
  archiveFeedback.textContent = profiles.length ? "" : "No removed profiles.";
  document.querySelector("#archived-members").replaceChildren(...profiles.map(profile => {
    const item = document.createElement("li");
    item.className = "profile-actions";
    const name = document.createElement("span");
    name.textContent = profile.name;
    item.append(name, action("Restore", `Restore ${profile.name}`, async button => {
      button.disabled = true;
      try {
        await SOMOY_API.request(profilePath(profile) + "/restore", {method: "POST"});
        await loadMembers();
      } catch (error) { showError(error); button.disabled = false; }
    }));
    return item;
  }));
}

let archiveRequest = 0;
async function loadArchived() {
  const current = ++archiveRequest;
  archiveFeedback.textContent = "Loading removed profiles…";
  try {
    const profiles = await SOMOY_API.request("/api/profiles?archived=true");
    if (current === archiveRequest) showRemoved(profiles);
  } catch (error) {
    if (current === archiveRequest) showError(error, archiveFeedback);
  }
}

async function loadMembers() {
  try {
    const profiles = await SOMOY_API.request("/api/profiles");
    scheduleRows.clear();
    members.replaceChildren(...profiles.map(profile => {
      const item = document.createElement("li");
      item.className = "card";
      const initials = document.createElement("span");
      initials.className = "member-initials";
      initials.setAttribute("aria-hidden", "true");
      initials.textContent = profile.name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join("").toLocaleUpperCase();
      const heading = document.createElement("h2");
      heading.textContent = profile.name;
      const link = document.createElement("a");
      link.href = somoyPageUrl("profile", {id: profile.id});
      link.className = "quiet";
      link.textContent = "Open records";
      link.setAttribute("aria-label", "Open records for " + profile.name);
      const medicineLink = document.createElement("a");
      medicineLink.textContent = "Medicines";
      medicineLink.className = "member-medicine-link";
      medicineLink.href = somoyPageUrl("medicines", {id: profile.id});
      medicineLink.setAttribute("aria-label", "Medicines for " + profile.name);
      const progress = document.createElement("p");
      progress.hidden = true;
      progress.className = "member-medicine-progress";
      const actions = document.createElement("div");
      actions.className = "profile-actions";
      actions.append(link, medicineLink);
      if (profile.access !== "viewer") {
        scheduleRows.set(profile.id, progress);
        actions.append(action("Edit", `Edit ${profile.name}`, () => editMember(profile)),
                       action("Share", `Share ${profile.name}`, () => openSharing(profile)),
                       action("Remove", `Remove ${profile.name}`, () => openRemove(profile)));
      }
      item.append(initials, heading);
      const labels = [profile.relationship, profile.access === "viewer" ? "Shared with you · view only" : ""].filter(Boolean);
      if (labels.length) {
        const description = document.createElement("p");
        description.className = "profile-label";
        description.textContent = labels.join(" · ");
        item.append(description);
      }
      item.append(actions, progress);
      return item;
    }));
    statusLine.textContent = profiles.length ? "" : "Add your first family member to get started.";
    refreshMedicineSummary();
    if (archived.open) loadArchived();
  } catch (error) {
    showError(error);
  }
}

async function refreshMedicineSummary() {
  if (document.hidden) return;
  if (!scheduleRows.size) { reminderStatus.textContent = ""; return; }
  try {
    const summary = await SOMOY_API.request("/api/medicine-summary");
    let due = 0;
    let refills = 0;
    for (const item of summary) {
      const row = scheduleRows.get(item.profile_id);
      if (!row) continue;
      due += item.due_today;
      refills += item.refills;
      const {taken, due: expected} = item.adherence;
      row.hidden = expected === 0;
      row.textContent = `Last 7 days · ${taken} of ${expected} due doses marked taken`;
    }
    const messages = [];
    if (due) messages.push(`${due} medicine ${due === 1 ? "dose" : "doses"} due today`);
    if (refills) messages.push(`${refills} refill ${refills === 1 ? "alert" : "alerts"}`);
    const message = messages.join(" · ");
    if (reminderStatus.textContent !== message) reminderStatus.textContent = message;
  } catch (error) {
    if ([401, 403].includes(error.status)) signOut();
    else reminderStatus.textContent = "Medicine reminders could not refresh.";
  }
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  const button = form.querySelector("[type=submit]");
  button.disabled = true;
  try {
    await SOMOY_API.request(editingMember ? profilePath(editingMember) : "/api/profiles", {
      method: editingMember ? "PUT" : "POST",
      body: JSON.stringify({name: form.elements.member.value.trim(), relationship: form.elements.relationship.value.trim(),
        date_of_birth: form.elements.birth_date.value || null, gender: form.elements.gender.value.trim()}),
    });
    form.reset();
    editor.close();
    await loadMembers();
  } catch (error) {
    showError(error, document.querySelector("#save-error"));
  } finally {
    button.disabled = false;
  }
});

shareForm.onsubmit = async event => {
  event.preventDefault();
  const profile = sharingMember;
  const button = shareForm.querySelector("[type=submit]");
  button.disabled = true;
  shareFeedback.textContent = "";
  try {
    await SOMOY_API.request(profilePath(profile) + "/viewers", {
      method: "POST", body: JSON.stringify({account_id: shareForm.elements.account_id.value.trim()}),
    });
    if (sharingMember === profile && shareDialog.open) {
      shareForm.reset();
      await loadViewers(profile);
      shareFeedback.textContent = "Read-only access granted.";
    }
  } catch (error) { showError(error, shareFeedback); }
  finally { button.disabled = false; }
};

removeForm.onsubmit = async event => {
  event.preventDefault();
  const button = removeForm.querySelector("[type=submit]");
  button.disabled = true;
  try {
    await SOMOY_API.request(profilePath(removingMember), {method: "DELETE"});
    removeDialog.close();
    await loadMembers();
  } catch (error) { showError(error, removeFeedback); }
  finally { button.disabled = false; }
};

const accountSharing = document.querySelector("#account-sharing");
const accountId = document.querySelector("#account-id");
const accountFeedback = document.querySelector("#account-feedback");
const copyAccountId = document.querySelector("#copy-account-id");
let loadingAccountId = false;
accountSharing.addEventListener("toggle", async () => {
  if (!accountSharing.open || accountId.value || loadingAccountId) return;
  loadingAccountId = true;
  accountFeedback.textContent = "Loading account ID…";
  try {
    accountId.value = (await SOMOY_API.request("/api/account")).id;
    copyAccountId.disabled = false;
    accountFeedback.textContent = "";
  } catch (error) { showError(error, accountFeedback); }
  finally { loadingAccountId = false; }
});
copyAccountId.disabled = true;
copyAccountId.onclick = async () => {
  try { await navigator.clipboard.writeText(accountId.value); accountFeedback.textContent = "Account ID copied."; }
  catch { accountId.select(); accountFeedback.textContent = "Select and copy the account ID above."; }
};
archived.addEventListener("toggle", () => { if (archived.open) loadArchived(); });

document.querySelector("#logout").addEventListener("click", signOut);
setInterval(refreshMedicineSummary, 30000);
document.addEventListener("visibilitychange", refreshMedicineSummary);
if (SOMOY_API.getToken()) loadMembers();
else signOut();
