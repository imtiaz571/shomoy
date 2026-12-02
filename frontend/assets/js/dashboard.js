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
  location.replace("index.html");
}

function showError(error) {
  if (error.status === 401 || error.status === 403) return signOut();
  (editor.open ? document.querySelector("#save-error") : statusLine).textContent = error.message;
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
      const link = document.createElement("a");
      link.href = "profile.html?id=" + encodeURIComponent(profile.id);
      link.className = "quiet";
      link.textContent = "Open records";
      link.setAttribute("aria-label", "Open records for " + profile.name);
      item.append(initials, heading, link);
      return item;
    }));
    statusLine.textContent = profiles.length ? "" : "Add your first family member to get started.";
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
