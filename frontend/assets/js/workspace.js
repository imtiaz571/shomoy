const page = document.body.dataset.page;
const params = new URLSearchParams(location.search);
const content = document.querySelector("#content");
const notice = document.querySelector("#notice");
const picker = document.querySelector("#person");
const documentBlockBytes = 4 * 1024 * 1024;
let id = params.get("id");
let profile;
let apiPath;
document.documentElement.dataset.theme = localStorage.getItem("somoy_theme") || "light";

function signOut() {
  SOMOY_API.clearSession();
  location.replace("index.php");
}
document.querySelector("#logout").onclick = signOut;
function fail(error) {
  if ([401,403].includes(error.status)) return signOut();
  notice.textContent = error.message;
}
function url(slug, record) {
  const query = new URLSearchParams({id});
  if (record) query.set("record", record);
  return slug + ".php?" + query;
}
function node(tag, text, parent = content) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  parent.append(item);
  return item;
}
function link(text, href, parent = content) {
  const item = node("a", text, parent);
  item.href = href;
  return item;
}
function row(record, parent = content) {
  const article = node("article", undefined, parent);
  link(record.filename, url("report-view", record.id), article);
  node("p", [record.kind === "prescription" ? "Prescription" : "Report",
    record.review ? "Confirmed · " + record.review.recorded_on : "Awaiting review"].join(" · "), article);
}
function overview() {
  node("p", "Original files and review status, together.");
  const card = node("section");
  card.className = "upload-card";
  node("h2", "Add to " + profile.name + "’s records", card);
  node("p", "Upload a lab report or prescription, then check its details against the original.", card);
  const actions = node("div", undefined, card);
  actions.className = "button-row";
  link("Upload report", url("upload-report"), actions);
  link("Upload prescription", url("upload-prescription"), actions);
  node("h2", "Documents");
  if (!profile.reports.length) node("p", "Upload the first document to start this profile.");
  profile.reports.forEach(record => row(record));
}
function upload() {
  const kind = page === "upload-prescription" ? "prescription" : "report";
  node("p", "Add a " + kind + " to " + profile.name + "’s records, then review its details.");
  const form = node("form");
  form.innerHTML = '<label for="file">Choose a PDF, JPEG or PNG (up to 4 MB)</label><input id="file" type="file" accept=".pdf,.jpg,.jpeg,.png" required><button class="primary">Upload and review</button>';
  form.onsubmit = async event => {
    event.preventDefault();
    const file = form.querySelector("input").files[0];
    if (!file || file.size > documentBlockBytes) {
      notice.textContent = "Choose a file up to 4 MB."; return;
    }
    const button = form.querySelector("button");
    button.disabled = true;
    notice.textContent = "Uploading…";
    try {
      const query = new URLSearchParams({filename:file.name, kind});
      const record = await SOMOY_API.request(apiPath + "/reports?" + query, {
        method:"POST", headers:{"Content-Type":"application/octet-stream"}, body:file
      });
      location.assign(url("report-view", record.id));
    } catch (error) { fail(error); button.disabled = false; }
  };
}
function field(parent, title, type, value, required, max) {
  const label = node("label", title, parent);
  const input = node("input", undefined, label);
  input.type = type;
  input.value = value || "";
  input.required = required;
  if (max) input.maxLength = max;
  return input;
}
async function originalDocument(recordId) {
  // Older originals can exceed Vercel's response limit. Assemble them in the browser.
  const path = apiPath + "/reports/" + encodeURIComponent(recordId);
  const parts = [];
  let part;
  do {
    part = await SOMOY_API.request(path + "?offset=" + parts.length * documentBlockBytes);
    parts.push(part);
  } while (part.size === documentBlockBytes);
  return new Blob(parts, {type: parts[0].type});
}

const analysisCopy = {
  bn: {
    heading: "যাচাই করা ফল", result: "ফল", range: "রিপোর্টে দেওয়া সীমা", missing: "লেখা হয়নি",
    outside: "রিপোর্টের সীমার বাইরে", unknown: "এই পরীক্ষার নামের সহজ ব্যাখ্যা এখনও যোগ করা হয়নি।",
    note: "এই তুলনা শুধু আপনার রিপোর্টে লেখা সীমা দিয়ে করা হয়েছে। ফলের অর্থ বুঝতে চিকিৎসকের সঙ্গে কথা বলতে পারেন।",
    source: "পরীক্ষা সম্পর্কে আরও পড়ুন (ইংরেজি)",
  },
  en: {
    heading: "Confirmed results", result: "Result", range: "Printed range", missing: "None entered",
    outside: "Outside the printed range", unknown: "A description for this test name is unavailable.",
    note: "These comparisons use the limits printed on this report. A healthcare professional can explain what the results mean for you.",
    source: "Read about this test",
  },
};

function showReportAnalysis(analysis) {
  const section = node("section");
  section.className = "report-analysis";
  const language = node("label", "Explanation language / ব্যাখ্যার ভাষা", section);
  const select = node("select", undefined, language);
  select.append(new Option("বাংলা", "bn"), new Option("English", "en"));
  select.value = localStorage.getItem("somoy-report-language") === "en" ? "en" : "bn";
  const results = node("div", undefined, section);

  function render() {
    const lang = select.value;
    const copy = analysisCopy[lang];
    results.lang = lang;
    results.replaceChildren();
    node("h2", copy.heading, results);
    node("p", copy.note, results);
    for (const line of analysis.lines) {
      const card = node("article", undefined, results);
      node("h3", line.label, card);
      node("p", `${copy.result}: ${line.value}`, card);
      node("p", `${copy.range}: ${line.detail || copy.missing}`, card);
      if (["above", "below"].includes(line.range_status)) {
        node("strong", copy.outside, card).className = "report-range-alert";
      }
      node("p", line.comparison[lang], card);
      node("p", line.description?.[lang] || copy.unknown, card);
      if (line.description) link(copy.source, line.description.source, card);
    }
  }

  select.onchange = () => { localStorage.setItem("somoy-report-language", select.value); render(); };
  render();
}

async function review() {
  const record = profile.reports.find(item => item.id === params.get("record"));
  if (!record) { node("p","Choose a document from the profile."); link("View documents",url("profile")); return; }
  const recordPath = apiPath + "/reports/" + record.id;
  const extractionPath = recordPath + "/extract";
  const prescription = record.kind === "prescription";
  let initialDraft;
  if (record.status === "extracted") {
    try { initialDraft = await SOMOY_API.request(extractionPath); }
    catch (error) { if (error.status !== 404) throw error; }
  }
  node("p", record.filename);
  if (record.review && !prescription) {
    try {
      showReportAnalysis(await SOMOY_API.request(recordPath + "/analysis"));
      document.querySelector("main h1").textContent = "Report analysis";
    } catch (error) { fail(error); }
  }
  const grid = node("div");
  grid.className = "review-grid";
  const source = node("section", undefined, grid);
  source.className = "review-source";
  node("h2", "Original document", source);
  const preview = node("button", "View original", source);
  preview.className = "quiet";
  preview.onclick = async () => {
    preview.disabled = true;
    try {
      const blob = await originalDocument(record.id);
      const pdf = blob.type === "application/pdf";
      if (!pdf && !["image/jpeg", "image/png"].includes(blob.type)) {
        notice.textContent = "Download the original to view this file.";
        return;
      }
      const address = URL.createObjectURL(blob);
      const viewer = node(pdf ? "iframe" : "img", undefined, source);
      if (pdf) viewer.title = record.filename;
      else viewer.alt = "Original document: " + record.filename;
      viewer.src = address;
      preview.hidden = true;
    } catch (error) { fail(error); }
    finally { preview.disabled = false; }
  };
  const download = node("button","Download original",source);
  download.className = "quiet";
  download.onclick = async () => {
    try {
      const blob = await originalDocument(record.id);
      const address = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = address; a.download = record.filename; a.click();
      setTimeout(() => URL.revokeObjectURL(address),60000);
    } catch (error) { fail(error); }
  };
  const form = node("form", undefined, grid);
  node("h2", record.review ? "Confirmed details" : "Verify details", form);
  node("p","Copy the details exactly as printed and check them against the original before saving.", form);
  const date = field(form,"Document date","date",record.review?.recorded_on,true);
  const lines = node("div",undefined,form);
  function addLine(line = {}) {
    const group = node("fieldset",undefined,lines);
    node("legend",prescription ? "Medicine" : "Test result",group);
    field(group,prescription ? "Medicine name" : "Test name","text",line.label,true,160).name = "label";
    field(group,prescription ? "Prescribed dose" : "Result and unit","text",line.value,true,250).name = "value";
    field(group,prescription ? "Timing as prescribed" : "Printed reference range","text",line.detail,false,250).name = "detail";
    const remove = node("button","Remove row",group);
    remove.type = "button"; remove.className = "quiet";
    remove.onclick = () => group.remove();
  }
  (record.review?.lines || initialDraft?.lines || []).forEach(addLine);
  if (!lines.childElementCount) addLine();
  if (!record.review) {
    const draftBox = node("div", undefined, source);
    function showDraft(draft) {
      draftBox.replaceChildren();
      const details = node("details", undefined, draftBox);
      details.open = true;
      node("summary", "Unverified text from the document", details);
      node("p", "Compare this text with the original. Enter or correct every detail you plan to save.", details);
      if (draft.truncated) node("p", "This draft reached its text limit. Add any remaining entries from the original manually.", details);
      node("p", draft.text, details).className = "ocr-draft-text";
    }
    if (initialDraft) showDraft(initialDraft);
    const pdf = record.content_type === "application/pdf" && !prescription;
    if (pdf || ["image/jpeg", "image/png"].includes(record.content_type)) {
      const extract = node("button", pdf ? "Read text from PDF" : "Read text from image", source);
      extract.type = "button";
      extract.className = "quiet";
      extract.onclick = async () => {
        extract.disabled = true;
        notice.textContent = "Reading text in this browser…";
        let readError;
        try {
          const moduleUrl = new URL("assets/js/report-ocr.mjs", location.href);
          const {readDocumentText, DocumentReadError} = await import(moduleUrl.href);
          readError = DocumentReadError;
          const reading = await readDocumentText(await originalDocument(record.id), (pageNumber, total) => {
            notice.textContent = `Reading PDF page ${pageNumber} of ${total}…`;
          });
          if (!reading.text) {
            notice.textContent = "No text was found. Enter the details manually or try a clearer scan.";
            return;
          }
          const draft = await SOMOY_API.request(extractionPath, {
            method: "POST",
            body: JSON.stringify(reading),
          });
          showDraft(draft);
          if (draft.lines.length && [...lines.querySelectorAll("input")].every(input => !input.value.trim())) {
            lines.replaceChildren();
            draft.lines.forEach(addLine);
          }
          notice.textContent = "Text is ready to review against the original.";
        } catch (error) {
          if (error.status) fail(error);
          else notice.textContent = readError && error instanceof readError ? error.message
            : "Could not read the document. You can enter the details manually.";
        } finally {
          extract.disabled = false;
        }
      };
    }
  }
  const add = node("button","Add row",form);
  add.type = "button"; add.className = "quiet"; add.onclick = () => addLine();
  const checked = field(form,"I checked these entries against the original document. ","checkbox","",true);
  const save = node("button","Save confirmed details",form);
  save.className = "primary";
  save.disabled = true;
  checked.onchange = () => { save.disabled = !checked.checked; };
  form.onsubmit = async event => {
    event.preventDefault();
    const entries = Array.from(lines.children, group => Object.fromEntries(
      Array.from(group.querySelectorAll("input"), input => [input.name,input.value.trim()])));
    if (!entries.length || !checked.checked) {notice.textContent = "Add and verify at least one row."; return;}
    save.disabled = true;
    checked.disabled = true;
    try {
      await SOMOY_API.request(recordPath+"/confirm",{method:"POST",
        body:JSON.stringify({recorded_on:date.value,lines:entries,verified_against_original:checked.checked})});
      if (prescription) location.assign(url("medicines"));
      else location.reload();
    } catch (error) { fail(error); checked.disabled = false; save.disabled = !checked.checked; }
  };
}
function confirmed() {
  return profile.reports.filter(r => r.status === "confirmed" && r.review)
    .sort((a,b) => b.review.recorded_on.localeCompare(a.review.recorded_on));
}
function displayEntries(records, term = "", parent = content) {
  let count = 0;
  for (const r of records) {
    const entries = r.review.lines.filter(line =>
      [line.label,line.value,line.detail,r.filename].join(" ").toLocaleLowerCase().includes(term));
    if (!entries.length) continue;
    const group = node("article",undefined,parent);
    node("strong", r.review.recorded_on, group);
    entries.forEach(line => {
      const rangeNote = {
        below: "Outside the printed range (lower end)",
        above: "Outside the printed range (upper end)",
        within: "Within the printed range"
      }[line.range_status];
      node("p", [line.label,line.value,line.detail,rangeNote].filter(Boolean).join(" · "), group);
    });
    link(r.filename,url("report-view",r.id),group);
    count += entries.length;
  }
  return count;
}
function history() {
  const meds = page === "medicines";
  node("p", meds ? "Dose and timing as confirmed from each dated prescription." : "Confirmed results by document date, newest first.");
  const records = confirmed().filter(r => r.kind === (meds ? "prescription" : "report"));
  if (!displayEntries(records)) {
    node("p",meds ? "No confirmed prescriptions yet." : "No confirmed results yet.");
    link("Review profile documents",url("profile"));
  }
}
function assistant() {
  const form = node("form");
  form.className = "assistant-search";
  node("p", "Search confirmed entries by test, medicine, or document name.", form);
  const input = field(form,"Search records","search","",true,160);
  input.placeholder = "Enter a name or keyword";
  const search = node("button","Find entries",form); search.className = "primary";
  const records = confirmed();
  const terms = [...new Set(records.flatMap(record => record.review.lines.map(line => line.label)).filter(Boolean))].slice(0, 3);
  if (terms.length) {
    const suggestions = node("div", undefined, form);
    suggestions.className = "search-suggestions";
    for (const term of terms) {
      const option = node("button", term, suggestions);
      option.type = "button";
      option.onclick = () => { input.value = term; form.requestSubmit(); };
    }
  }
  const results = node("div");
  form.onsubmit = event => {
    event.preventDefault();
    results.replaceChildren();
    const count = displayEntries(records,input.value.trim().toLocaleLowerCase(),results);
    notice.textContent = count ? count+" matching entries." : "No matching confirmed entries.";
  };
}
async function start() {
  if (!SOMOY_API.getToken()) return signOut();
  const people = await SOMOY_API.request("/api/profiles");
  picker.replaceChildren(...people.map(p => new Option(p.name,p.id)));
  if (!people.length) { notice.textContent = "Add a family member on the dashboard to get started."; return; }
  picker.disabled = false;
  picker.onchange = () => { id = picker.value; location.assign(url(page === "report-view" ? "profile" : page)); };
  if (!id) { id = people[0].id; location.replace(url(page)); return; }
  picker.value = id;
  apiPath = "/api/profiles/"+encodeURIComponent(id);
  profile = await SOMOY_API.request(apiPath);
  document.querySelector("#owner-name").textContent = profile.name;
  notice.textContent = "";
  content.hidden = false;
  if (page === "profile") overview();
  else if (page.startsWith("upload-")) upload();
  else if (page === "report-view") await review();
  else if (page === "ai-assistant") assistant();
  else history();
}
start().catch(fail);
