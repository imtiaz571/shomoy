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
  location.replace(somoyPageUrl("index"));
}
document.querySelector("#logout").onclick = signOut;
function fail(error) {
  if ([401,403].includes(error.status)) return signOut();
  notice.textContent = error.message;
}
function url(slug, record) {
  const query = new URLSearchParams({id});
  if (record) query.set("record", record);
  return somoyPageUrl(slug, query);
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
  const facts = [profile.relationship, profile.date_of_birth && `Date of birth: ${profile.date_of_birth}`, profile.gender].filter(Boolean);
  if (facts.length) node("p", facts.join(" · "));
  if (profile.access === "viewer") node("p", "Read-only access to confirmed documents.");
  else {
    const card = node("section");
    card.className = "upload-card";
    node("h2", "Add to " + profile.name + "’s records", card);
    node("p", "Upload a lab report or prescription, then check its details against the original.", card);
    const actions = node("div", undefined, card);
    actions.className = "button-row";
    link("Upload report", url("upload-report"), actions);
    link("Upload prescription", url("upload-prescription"), actions);
  }
  node("h2", "Documents");
  if (!profile.reports.length) node("p", profile.access === "viewer" ? "No confirmed documents yet." : "Upload the first document to start this profile.");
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

function handwritingCrop(recordId, source) {
  const details = node("details", undefined, source);
  node("summary", "Select the medicine area", details);
  node("p", "Move the four edges to frame all medicine names, doses and instructions.", details);
  const frame = node("div", undefined, details);
  frame.className = "handwriting-crop";
  frame.hidden = true;
  const image = node("img", undefined, frame);
  image.alt = "Original prescription with selected reading area";
  const outline = node("div", undefined, frame);
  outline.setAttribute("aria-hidden", "true");
  const controls = node("div", undefined, details);
  controls.hidden = true;
  const edges = {};
  for (const [edge, label, initial] of [["left", "Left edge", 0], ["top", "Top edge", 0],
    ["right", "Right edge", 100], ["bottom", "Bottom edge", 100]]) {
    const slider = field(controls, label, "range", initial, false);
    slider.value = initial;
    edges[edge] = slider;
    slider.addEventListener("input", updateOutline);
  }
  function selection() {
    return Object.fromEntries(Object.entries(edges).map(([edge, slider]) => [edge, slider.valueAsNumber]));
  }
  function updateOutline() {
    const {left, top, right, bottom} = selection();
    edges.left.max = right - 10;
    edges.top.max = bottom - 10;
    edges.right.min = left + 10;
    edges.bottom.min = top + 10;
    outline.style.inset = `${top}% ${100 - right}% ${100 - bottom}% ${left}%`;
  }
  updateOutline();
  const status = node("p", "", details);
  status.setAttribute("role", "status");
  let loading = false;
  details.ontoggle = async () => {
    if (!details.open || loading || !frame.hidden) return;
    loading = true;
    status.textContent = "Loading photo…";
    let address;
    try {
      address = URL.createObjectURL(await originalDocument(recordId));
      image.src = address;
      await image.decode();
      frame.hidden = controls.hidden = false;
      status.textContent = "";
    } catch {
      status.textContent = "Could not open the photo. Close and reopen this section to try again.";
    } finally {
      if (address) URL.revokeObjectURL(address);
      loading = false;
    }
  };
  return () => {
    if (!details.open) return null;
    if (frame.hidden) throw new Error("Wait for the photo, or close the selection to read the full image.");
    return selection();
  };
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
  if (profile.access === "viewer") {
    if (prescription) {
      const summary = node("article", undefined, grid);
      node("h2", "Confirmed prescription", summary);
      node("p", record.review.recorded_on, summary);
      for (const line of record.review.lines) {
        node("p", [line.label, line.value, line.detail, line.meal_instruction].filter(Boolean).join(" · "), summary);
      }
    }
    return;
  }
  const form = node("form", undefined, grid);
  node("h2", record.review ? "Confirmed details" : "Verify details", form);
  node("p","Copy the details exactly as printed and check them against the original before saving.", form);
  if (prescription && record.review) node("p", "Confirming this prescription again stops its existing reminders. Set up new times in Medicines afterwards.", form);
  const date = field(form,"Document date","date",record.review?.recorded_on,true);
  const lines = node("div",undefined,form);
  function addLine(line = {}) {
    const group = node("fieldset",undefined,lines);
    node("legend",prescription ? "Medicine" : "Test result",group);
    field(group,prescription ? "Medicine name" : "Test name","text",line.label,true,160).name = "label";
    field(group,prescription ? "Dose or strength as written" : "Result and unit","text",line.value,true,250).name = "value";
    field(group,prescription ? "Timing as prescribed" : "Printed reference range","text",line.detail,false,250).name = "detail";
    if (prescription) field(group,"Meal instructions as prescribed","text",line.meal_instruction,false,250).name = "meal_instruction";
    const remove = node("button","Remove row",group);
    remove.type = "button"; remove.className = "quiet";
    remove.onclick = () => { group.remove(); resetReview(); };
    return group;
  }
  const initialRows = initialDraft?.method === "handwriting" ? [] : initialDraft?.lines;
  (record.review?.lines || initialRows || []).forEach(addLine);
  if (!lines.childElementCount) addLine();
  if (!record.review) {
    const draftBox = node("div", undefined, source);
    const rowState = () => JSON.stringify([...lines.querySelectorAll("input")].map(input => input.value.trim()));
    let originalRows = rowState();
    let extracting = false;
    function showDraft(draft) {
      draftBox.replaceChildren();
      const details = node("details", undefined, draftBox);
      details.open = true;
      if (draft.method === "handwriting") {
        node("summary", "Unverified handwriting suggestions", details);
        node("p", "Compare each suggestion with the original. Copy a suggestion into the review form to check and edit its details.", details);
        const list = node("ul", undefined, details);
        for (const line of draft.lines) {
          const item = node("li", undefined, list);
          node("p", [line.label || "Medicine name unclear", line.value || "Dose or strength unclear",
            line.detail, line.meal_instruction].filter(Boolean).join(" · "), item);
          if (line.name_uncertain) node("p", "Name uncertain. Check the spelling on the original.", item);
          const use = node("button", "Copy to review", item);
          use.type = "button";
          use.className = "quiet";
          if (line.label) use.setAttribute("aria-label", `Copy ${line.label} to review`);
          use.onclick = () => {
            const empty = [...lines.children].find(group =>
              [...group.querySelectorAll("input")].every(input => !input.value.trim()));
            if (empty) empty.remove();
            const row = addLine(line);
            resetReview();
            use.disabled = true;
            use.textContent = "Copied to review";
            const required = [...row.querySelectorAll("input[required]")];
            (required.find(input => !input.value.trim()) || required[0]).focus();
          };
        }
        if (draft.text) {
          const transcription = node("details", undefined, details);
          node("summary", "View unverified transcription", transcription);
          node("p", draft.text, transcription).className = "ocr-draft-text";
        }
        return;
      }
      node("summary", "Unverified text from the document", details);
      node("p", "Compare this text with the original. Enter or correct every detail you plan to save.", details);
      if (draft.truncated) node("p", "This draft reached its text limit. Add any remaining entries from the original manually.", details);
      node("p", draft.text, details).className = "ocr-draft-text";
    }
    function showNewDraft(draft) {
      showDraft(draft);
      if (draft.lines.length && rowState() === originalRows) {
        lines.replaceChildren();
        draft.lines.forEach(addLine);
        originalRows = rowState();
        resetReview();
      }
    }
    if (initialDraft) showDraft(initialDraft);
    if (record.handwriting_available) {
      const getCrop = handwritingCrop(record.id, source);
      if (record.handwriting_provider) {
        node("p", `Read handwriting sends the selected medicine area to ${record.handwriting_provider}. With no selection, it sends the full photo.`, source);
      }
      const handwriting = node("button", "Read handwriting", source);
      handwriting.type = "button";
      handwriting.className = "quiet";
      handwriting.onclick = async () => {
        if (extracting) return;
        extracting = handwriting.disabled = true;
        notice.textContent = "Reading handwriting. The first scan can take a few minutes…";
        try {
          const crop = getCrop();
          const draft = await SOMOY_API.request(recordPath + "/extract-handwriting", {
            method: "POST", body: crop ? JSON.stringify(crop) : undefined,
          });
          if (!draft.lines.length) {
            if (draft.text) {
              showDraft(draft);
              notice.textContent = "Text was found. Check it against the original and enter the medicine details you can verify.";
              return;
            }
            notice.textContent = "No medicine rows were readable. Try a closer photo of the medicine section in even light, or enter the details manually.";
            return;
          }
          showDraft(draft);
          notice.textContent = "Handwriting suggestions are ready. Compare them with the original before copying them to review.";
        } catch (error) { fail(error); }
        finally { extracting = handwriting.disabled = false; }
      };
    } else if (prescription) {
      node("p", "Handwriting recognition requires a JPEG or PNG photo and a handwriting reader enabled on this server.", source);
    }
    const pdf = record.content_type === "application/pdf";
    if (pdf || ["image/jpeg", "image/png"].includes(record.content_type)) {
      const extractLabel = prescription ? "Read printed text" : pdf ? "Read text from PDF" : "Read text from image";
      const extract = node("button", extractLabel, source);
      extract.type = "button";
      extract.className = "quiet";
      extract.onclick = async () => {
        if (extracting) return;
        extracting = extract.disabled = true;
        notice.textContent = "Reading text in this browser…";
        let readError;
        try {
          const moduleUrl = new URL("/assets/js/report-ocr.mjs", location.origin);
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
          showNewDraft(draft);
          notice.textContent = "Text is ready to review against the original.";
        } catch (error) {
          if (error.status) fail(error);
          else notice.textContent = readError && error instanceof readError ? error.message
            : "Could not read the document. You can enter the details manually.";
        } finally {
          extracting = extract.disabled = false;
        }
      };
    }
  }
  const add = node("button","Add row",form);
  add.type = "button"; add.className = "quiet"; add.onclick = () => { addLine(); resetReview(); };
  const checked = field(form,"I checked these entries against the original document. ","checkbox","",true);
  const save = node("button","Save confirmed details",form);
  save.className = "primary";
  save.disabled = true;
  function resetReview() { checked.checked = false; save.disabled = true; }
  lines.addEventListener("input", resetReview);
  date.addEventListener("input", resetReview);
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
async function start() {
  if (!SOMOY_API.getToken()) return signOut();
  const people = await SOMOY_API.request("/api/profiles");
  picker.replaceChildren(...people.map(p => new Option(p.access === "viewer" ? `${p.name} (view only)` : p.name,p.id)));
  if (!people.length) { notice.textContent = "Add a family member on the dashboard to get started."; return; }
  picker.disabled = false;
  picker.onchange = () => { id = picker.value; location.assign(url(page === "report-view" ? "profile" : page)); };
  if (!id) {
    id = (people.find(person => person.access !== "viewer") || people[0]).id;
    window.history.replaceState(null, "", url(page, params.get("record")));
  }
  picker.value = id;
  apiPath = "/api/profiles/"+encodeURIComponent(id);
  profile = people.find(person => person.id === id);
  if (!profile) { notice.textContent = "Family member not found."; return; }
  if (page === "profile") {
    profile = await SOMOY_API.request(apiPath);
  } else if (page === "report-view") {
    const record = params.get("record");
    profile = record
      ? await SOMOY_API.request(apiPath + "?" + new URLSearchParams({record_id: record}))
      : {...profile, reports: []};
  }
  document.querySelector("#owner-name").textContent = profile.name;
  notice.textContent = "";
  content.hidden = false;
  if (page === "profile") overview();
  else if (page.startsWith("upload-")) {
    if (profile.access === "viewer") {
      node("p", "The profile owner can upload documents.");
      link("View confirmed documents", url("profile"));
    } else upload();
  }
  else if (page === "report-view") await review();
  else if (page === "ai-assistant") showAssistant();
  else if (page === "medicines") await medicineSchedule();
  else if (page === "timeline") await showTimeline();
}
start().catch(fail);
