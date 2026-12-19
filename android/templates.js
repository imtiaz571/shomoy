// Static templates and motion from the supplied SHOMOY design.
export const handwriting = `<span class="hand"><svg viewBox="0 0 200 34" fill="none" stroke="#33509E" stroke-width="2.2" stroke-linecap="round"><path d="M3 22c8-12 13-12 16-2 2 8 8 7 11-3 2-8 7-8 10 1 2 8 8 8 12 2 5-9 10-10 13-3 2 7 8 7 12 0 5-9 11-11 14-3 2 7 8 7 12 1 5-9 10-10 13-3 2 7 9 7 13 0 5-9 10-10 13-3 2 7 8 7 12 0 5-9 11-11 14-3 2 7 8 8 12 1 5-9 10-10 14-3 2 7 8 7 12 0 5-9 10-10 13-3"/></svg></span>`;
export const emptyMark = `<span class="empty-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8.5" stroke-dasharray="3 4"/><path d="M12 8v8M8 12h8"/></svg></span>`;
// The verify screen's paper sketch (decorative) and the gate's shield icon.
export const paper = `<div class="paper" aria-hidden="true"><div class="ph"></div><div class="pl"></div><div class="pl short"></div><div class="pl"></div><div class="hand"><svg viewBox="0 0 320 40" fill="none" stroke="#33509E" stroke-width="2.2" stroke-linecap="round"><path d="M4 26c10-14 16-14 20-2 3 9 10 8 14-4 3-9 9-9 12 1 3 9 10 10 15 2 6-10 12-12 16-3 3 8 10 8 15 0 6-10 13-13 17-4 3 8 10 9 15 1 6-10 13-12 17-3 3 8 11 8 16 0 6-10 12-12 16-3 3 8 10 8 15 0 6-10 13-13 17-4 3 8 10 9 15 1 6-10 12-12 16-3 3 8 10 8 15 0 6-10 13-13 17-4 3 8 11 9 16 1 6-10 12-12 16-3"/></svg></div><div class="pl short"></div></div>`;
export const shield = `<svg class="gate-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 12l2 2 4-5"/><path d="M12 3l7 3v5c0 5-3.2 8.4-7 10-3.8-1.6-7-5-7-10V6l7-3Z"/></svg>`;
export const home = `    <section class="screen active" id="screen-home" aria-label="Home">
      <div class="top">
        <div class="hello">
          <small></small>
          <b></b>
        </div>
        <button class="circle-btn" id="langBtn" aria-label="Switch language">বাং</button>
        <button class="circle-btn" id="simpleBtn" aria-label="Simple mode, bigger text" aria-pressed="false">Aa</button>
      </div>

      <div class="family family-row" role="group" aria-label="Choose family member" id="familyRow"></div>

      <div class="ringwrap" role="img" id="ringLabel" aria-label="">
        <svg viewBox="0 0 300 300" aria-hidden="true">
          <circle class="ring-track" cx="150" cy="150" r="128"></circle>
          <circle class="ring-seg" id="seg1" cx="150" cy="150" r="128" stroke="#E8B84B"></circle>
          <circle class="ring-seg" id="seg2" cx="150" cy="150" r="128" stroke="#86B48C"></circle>
          <circle class="ring-seg" id="seg3" cx="150" cy="150" r="128" stroke="#EEA3BE"></circle>
          <circle class="ring-seg" id="seg4" cx="150" cy="150" r="128" stroke="#97BADB"></circle>
        </svg>
        <span class="ring-badge" aria-hidden="true" style="color:#A87B12"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 18a6 6 0 0 1 12 0"/><path d="M12 5V3M4.5 10 3 8.5M19.5 10 21 8.5M3 21h18"/></svg></span>
        <span class="ring-badge" aria-hidden="true" style="color:#2E6B44"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="3" y="8.5" width="18" height="7" rx="3.5" transform="rotate(-35 12 12)"/><path d="m9.6 7.2 4.8 6.9"/></svg></span>
        <span class="ring-badge" aria-hidden="true" style="color:#A03D63"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z"/></svg></span>
        <span class="ring-badge" aria-hidden="true" style="color:#2C4A68"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20.5s-7-4.6-7-10A4 4 0 0 1 12 8a4 4 0 0 1 7 2.5c0 5.4-7 10-7 10Z"/></svg></span>
        <div class="ring-centre">
          <div class="big"><span id="ringNum">0</span><small id="ringDen">/0</small></div>
          <p><span class="who" id="ringWho"></span><br>
          <span data-en="doses taken today" data-bn="আজকের ওষুধ খাওয়া হয়েছে">doses taken today</span></p>
        </div>
      </div>

      <button class="pill" id="nextDoseBtn">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5 9.5 18 20 6.5"/></svg>
        <span id="nextDoseText"></span>
      </button>
      <p class="nextline" id="nextLine"></p>

      <div class="shortcuts">
        <button class="short" data-add="report">
          <i style="background:var(--blue-soft)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/></svg></i>
          <span data-en="Report" data-bn="রিপোর্ট">Report</span>
        </button>
        <button class="short" data-add="rx">
          <i style="background:var(--mustard-soft)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/></svg></i>
          <span data-en="Prescription" data-bn="প্রেসক্রিপশন">Prescription</span>
        </button>
        <button class="short" data-goto="assistant">
          <i style="background:var(--pink-soft)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5Z"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01"/></svg></i>
          <span data-en="Ask" data-bn="জিজ্ঞাসা">Ask</span>
        </button>
      </div>

      <button class="card verify" data-goto="verify">
        <span class="spark"><svg viewBox="0 0 24 24" fill="none" stroke="#8A6408" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4" width="14" height="17" rx="3"/><path d="M9 4.5V3h6v1.5M9 13l2 2 4-4.5"/></svg></span>
        <div>
          <h3></h3>
          <p></p>
        </div>
        <span class="go" aria-hidden="true">→</span>
      </button>

      <button class="card assistant" data-goto="assistant">
        <span class="spark"><svg viewBox="0 0 24 24" fill="none" stroke="#C2577F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z"/><path d="M19 16.5l.8 2.2 2.2.8-2.2.8L19 22.5l-.8-2.2-2.2-.8 2.2-.8z"/></svg></span>
        <div>
          <h3></h3>
          <p></p>
        </div>
        <span class="go"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-6-6 6 6-6 6"/></svg></span>
      </button>

      <div class="rows">
        <h2 data-en="Family today" data-bn="আজ পরিবার">Family today</h2>
        <div id="familyRows"></div>
      </div>
    </section>`;
export const medicines = `    <section class="screen" id="screen-medicines" aria-label="Medicines">
      <div class="head">
        <small id="medWho"></small>
        <h2 data-en="Today's medicine" data-bn="আজকের ওষুধ">Today's medicine</h2>
        <p data-en="Tap the circle when a dose is taken. Reminders come only from prescriptions you confirmed." data-bn="ওষুধ খেলে বৃত্তে চাপ দিন। শুধু যাচাই করা প্রেসক্রিপশন থেকেই রিমাইন্ডার আসে।">Tap the circle when a dose is taken. Reminders come only from prescriptions you confirmed.</p>
      </div>
      <div id="doseList"></div></section>`;
export const docs = `    <section class="screen" id="screen-docs" aria-label="Reports">
      <div class="head">
        <small data-en="Per family member" data-bn="প্রতি সদস্যের জন্য">Per family member</small>
        <h2 data-en="Reports" data-bn="রিপোর্ট">Reports</h2>
        <p data-en="Photos you added, and the health timeline they build. Yellow still needs your check." data-bn="আপনার যোগ করা ছবি, আর তা দিয়ে তৈরি স্বাস্থ্যের ইতিহাস। হলুদ মানে যাচাই বাকি।">Photos you added, and the health timeline they build. Yellow still needs your check.</p>
      </div>

      <div class="family compact family-row" role="group" aria-label="Choose family member"></div>

      <div class="seg" id="docsSeg" data-active="timeline" role="tablist" aria-label="Reports view">
        <span class="seg-ind" aria-hidden="true"></span>
        <button class="seg-btn" role="tab" data-view="photos" aria-selected="false">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="15" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="m5 19 5-5 3.5 3.5L17 14l2 2"/></svg>
          <span data-en="Photos" data-bn="ছবি">Photos</span>
        </button>
        <button class="seg-btn" role="tab" data-view="timeline" aria-selected="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 4v16"/><circle cx="7" cy="7" r="2.2" fill="currentColor" stroke="none"/><circle cx="7" cy="13" r="2.2" fill="currentColor" stroke="none"/><circle cx="7" cy="19" r="2.2" fill="currentColor" stroke="none"/><path d="M12.5 7H20M12.5 13h5.5M12.5 19H20"/></svg>
          <span data-en="Timeline" data-bn="টাইমলাইন">Timeline</span>
        </button>
      </div>

      <div class="docs-panel" id="panel-photos" role="tabpanel" aria-label="Report photos">
        <div class="grid" id="docGrid"></div>
      </div>
      <div class="docs-panel active" id="panel-timeline" role="tabpanel" aria-label="Health timeline">
        <div class="tl" id="timeline"></div>
      </div>
    </section>`;
export const review = `        <div class="head">
          <small data-en="Step 2 of 3 · your check" data-bn="ধাপ ২/৩ · আপনার যাচাই">Step 2 of 3 · your check</small>
          <h2 data-en="Did SHOMOY read<br>this right?" data-bn="SHOMOY ঠিক<br>পড়েছে তো?">Did SHOMOY read<br>this right?</h2>
        </div>
        <div class="steps" aria-hidden="true">
          <span class="s done"><i>✓</i><span data-en="Photo" data-bn="ছবি">Photo</span></span><span class="link"></span>
          <span class="s now"><i>2</i><span data-en="You check" data-bn="যাচাই">You check</span></span><span class="link"></span>
          <span class="s"><i>3</i><span data-en="Reminders" data-bn="রিমাইন্ডার">Reminders</span></span>
        </div>`;
export const ask = `    <section class="screen" id="screen-assistant" aria-label="Ask SHOMOY">
      <div class="head">
        <small data-en="Answers from confirmed records only" data-bn="শুধু যাচাই করা তথ্য থেকে উত্তর">Answers from confirmed records only</small>
        <h2 data-en="Ask SHOMOY" data-bn="SHOMOY-কে জিজ্ঞাসা করুন">Ask SHOMOY</h2>
      </div></section>`;
export const send = `          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5m-6 6 6-6 6 6"/></svg>`;
export const frame = `    <div class="ptr" id="ptr" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="#2F6B45" stroke-width="2.6" stroke-linecap="round"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 3v4h-4"/></svg>
    </div>
    <div class="viewport" id="viewport"></div><nav class="nav" aria-label="Main">
  <span class="nav-indicator" id="navIndicator" aria-hidden="true"></span>
  <button data-goto="home" class="active">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11 12 4l8 7"/><path d="M6 9.5V20h12V9.5"/></svg>
    <span data-en="Home" data-bn="হোম">Home</span>
  </button>
  <button data-goto="medicines">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="2.5" y="8.5" width="19" height="7.5" rx="3.75" transform="rotate(-35 12 12)"/><path d="m9.6 7.2 4.8 6.9"/></svg>
    <span data-en="Medicine" data-bn="ওষুধ">Medicine</span>
  </button>
  <button class="plus" id="plusBtn" aria-label="Add a prescription or report" aria-haspopup="dialog">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
  </button>
  <button data-goto="docs">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="15" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="m5 19 5-5 3.5 3.5L17 14l2 2"/></svg>
    <span data-en="Reports" data-bn="রিপোর্ট">Reports</span>
    <span class="badge" hidden>0</span>
  </button>
  <button data-goto="assistant">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5Z"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01"/></svg>
    <span data-en="Ask" data-bn="জিজ্ঞাসা">Ask</span>
  </button>
</nav>
    <!-- add sheet -->
<div class="scrim" id="scrim"></div>
<div class="photo-sheet" role="dialog" aria-modal="true" aria-label="Add a photo" id="sheet" inert>
  <div class="grab"></div>
  <h3 data-en="Add a photo" data-bn="ছবি যোগ করুন">Add a photo</h3>
  <p data-en="SHOMOY reads it, then you check it. Nothing is used before that." data-bn="SHOMOY পড়বে, তারপর আপনি যাচাই করবেন। তার আগে কিছুই ব্যবহার হবে না।">SHOMOY reads it, then you check it. Nothing is used before that.</p>
  <button class="choice c-mustard" data-add="rx">
    <i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/></svg></i>
    <span><b data-en="Prescription" data-bn="প্রেসক্রিপশন">Prescription</b>
    <small data-en="Medicines become reminders after you confirm" data-bn="যাচাইয়ের পর ওষুধের রিমাইন্ডার হবে">Medicines become reminders after you confirm</small></span>
    <span class="go" aria-hidden="true">→</span>
  </button>
  <button class="choice c-blue" data-add="report">
    <i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/></svg></i>
    <span><b data-en="Lab report" data-bn="ল্যাব রিপোর্ট">Lab report</b>
    <small data-en="Explained in simple Bangla after you confirm" data-bn="যাচাইয়ের পর সহজ বাংলায় ব্যাখ্যা পাবেন">Explained in simple Bangla after you confirm</small></span>
    <span class="go" aria-hidden="true">→</span>
  </button>
</div>`;
export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// Like the reference's module-level ringFrac: the ring resumes where it last stood.
const lastRing = {frac:null, num:'0'};
// The arcs continue from the previous screen's position; the number stays hidden
// (.ringwrap.loading) until this member's doses arrive, so no stale value shows.
export function ringController(root, name){
  const $ = selector => root.querySelector(selector), $$ = selector => root.querySelectorAll(selector);
  const CIRC = 2 * Math.PI * 128;
  var segs = [$("#seg1"), $("#seg2"), $("#seg3"), $("#seg4")];
  var ringBadges = $$(".ring-badge");
  var shares = [0.34, 0.27, 0.21, 0.18]; /* mustard, sage, pink, blue */
  var ringFrac = null, ringRAF = null;
  function paintRing(frac, targetFrac){
    var gap = 0.028, start = 0;
    segs.forEach(function(seg, i){
      var span = shares[i] * frac;
      var len = Math.max(0, span - gap) * CIRC;
      seg.style.strokeDasharray = len + " " + CIRC;
      seg.style.strokeDashoffset = (-start * CIRC);
      var badge = ringBadges[i];
      if (badge){
        var ang = (start + span / 2) * Math.PI * 2;
        badge.style.left = (50 + 42.7 * Math.sin(ang)) + "%";
        badge.style.top = (50 - 42.7 * Math.cos(ang)) + "%";
        badge.style.opacity = (span > 0.035 && shares[i] * (targetFrac == null ? frac : targetFrac) > 0.035) ? "1" : "0";
      }
      start += span;
    });
  }
  if (lastRing.frac !== null) {
    ringFrac = lastRing.frac;
    $("#ringNum").textContent = lastRing.num;
  }
  paintRing(ringFrac || 0);
  $("#ringWho").textContent = name || "";
  return function drawRing(current){
    var total = current.doses.length, t = current.doses.filter(d => d.log?.status === "taken").length;
    var target = total ? t / total : 0;
    lastRing.frac = target; lastRing.num = String(t);
    var from = (ringFrac === null) ? 0 : ringFrac;
    var numEl = $("#ringNum");
    var fromNum = parseInt(numEl.textContent, 10) || 0;
    if (ringRAF) cancelAnimationFrame(ringRAF);
    $("#ringDen").textContent = "/" + total;
    $("#ringWho").textContent = current.name;
    $("#ringLabel").setAttribute("aria-label",
      current.name + " has taken " + t + " of " + total + " doses today");

    if (reducedMotion() || Math.abs(target - from) < 0.001){
      ringFrac = target; paintRing(target, target); numEl.textContent = t; return;
    }
    var t0 = null;
    function step(ts){
      if (!t0) t0 = ts;
      var pr = Math.min(1, (ts - t0) / 620);
      var eased = 1 - Math.pow(1 - pr, 3);
      ringFrac = from + (target - from) * eased;
      paintRing(ringFrac, target);
      numEl.textContent = Math.max(0, Math.min(total, Math.round(fromNum + (t - fromNum) * eased)));
      if (pr < 1) ringRAF = requestAnimationFrame(step);
      else { ringFrac = target; paintRing(target, target); numEl.textContent = t; }
    }
    ringRAF = requestAnimationFrame(step);
    if (fromNum !== t && ringFrac !== null){
      var big = numEl.parentNode;
      big.classList.remove("pop"); void big.offsetWidth; big.classList.add("pop");
    }
  }
}
export function motion(phone, closeSheet) {
  const $ = selector => phone.querySelector(selector);
  /* ripple on every tappable */
  phone.addEventListener("pointerdown", function(e){
    if (reducedMotion()) return;
    var btn = e.target.closest("button");
    if (!btn || btn.disabled) return;
    var r = btn.getBoundingClientRect();
    if (!r.width) return;
    var host = document.createElement("span");
    host.className = "ripple-host";
    var ink = document.createElement("span");
    ink.className = "ripple-ink";
    var size = Math.min(240, Math.max(r.width, r.height) * 2.1);
    ink.style.width = ink.style.height = size + "px";
    ink.style.left = (e.clientX - r.left) + "px";
    ink.style.top = (e.clientY - r.top) + "px";
    host.appendChild(ink);
    btn.appendChild(host);
    setTimeout(function(){ host.remove(); }, 600);
  }, {passive:true});
  (function sheetDrag(){
    var sheet = $("#sheet"), scrim = $("#scrim");
    var startY = 0, dy = 0, lastY = 0, lastT = 0, velocity = 0, dragging = false;
    sheet.addEventListener("pointerdown", function(e){
      if (!e.target.closest(".grab")) return;
      dragging = true; dy = 0; velocity = 0;
      startY = lastY = e.clientY; lastT = performance.now();
      sheet.classList.add("dragging");
      try { sheet.setPointerCapture(e.pointerId); } catch (err) {}
    });
    sheet.addEventListener("pointermove", function(e){
      if (!dragging) return;
      var now = performance.now();
      if (now > lastT) velocity = (e.clientY - lastY) / (now - lastT);
      lastY = e.clientY; lastT = now;
      dy = Math.max(0, e.clientY - startY);
      sheet.style.transform = "translateY(" + dy + "px)";
      scrim.style.opacity = Math.max(0, 1 - dy / 340);
    });
    function end(){
      if (!dragging) return;
      dragging = false;
      sheet.classList.remove("dragging");
      if (dy > 110 || velocity > 0.55){
        
        closeSheet();
      } else {
        sheet.style.transform = "";
        scrim.style.opacity = "";
      }
      dy = 0;
    }
    sheet.addEventListener("pointerup", end);
    sheet.addEventListener("pointercancel", end);
  })();
}
export function burst(anchor){
    if (reducedMotion()) return;
    var phone = anchor.closest(".phone"), pr = phone.getBoundingClientRect(), r = anchor.getBoundingClientRect();
    var colors = ["#E8B84B","#86B48C","#EEA3BE","#97BADB"];
    var wrap = document.createElement("span");
    wrap.className = "burst";
    wrap.style.left = (r.left - pr.left - phone.clientLeft + r.width / 2) + "px";
    wrap.style.top = (r.top - pr.top - phone.clientTop + r.height / 2) + "px";
    for (var i = 0; i < 24; i++){
      var pc = document.createElement("i");
      var ang = (i / 24) * Math.PI * 2 + (i % 3) * 0.22;
      var dist = 58 + ((i * 37) % 52);
      pc.style.background = colors[i % 4];
      if (i % 3 === 0) pc.style.borderRadius = "2px";
      pc.style.setProperty("--x", Math.cos(ang) * dist + "px");
      pc.style.setProperty("--y", Math.sin(ang) * dist - 14 + "px");
      pc.style.setProperty("--r", ((i * 53) % 360) + "deg");
      wrap.appendChild(pc);
    }
    phone.appendChild(wrap);
    setTimeout(function(){ wrap.remove(); }, 900);
  }

export function pullToRefresh(phone,refresh) {
  /* pull to refresh on the app viewport */
  (function pullRefresh(){
    const vp = phone.querySelector(".viewport"), ptr = phone.querySelector(".ptr");
    var startY = 0, startX = 0, pull = 0, tracking = false, ticked = false, refreshing = false;
    function begin(x, y, target){
      if (!vp.querySelector("#screen-home, #screen-docs, #screen-medicines") || refreshing || vp.scrollTop > 0) return;
      if (target.closest("button, input, .sheet")) return;
      if (phone.parentElement.classList.contains("sheet-open")) return;
      tracking = true; ticked = false; pull = 0; startX = x; startY = y;
    }
    function move(x, y){
      if (!tracking) return false;
      var dy = y - startY, dx = x - startX;
      if (dy <= 10 || dy < Math.abs(dx) * 1.4) return false;
      pull = Math.min(dy, 118);
      ptr.style.opacity = Math.min(1, pull / 66);
      ptr.style.transform = "translateY(" + (-58 + pull * 0.78) + "px) scale(" + (0.75 + Math.min(0.25, pull / 300)) + ") rotate(" + (pull * 2.2) + "deg)";
      if (!ticked && pull >= 72){ ticked = true;  }
      return true;
    }
    function finish(){
      if (!tracking) return;
      tracking = false;
      if (pull >= 72 && !refreshing){
        refreshing = true;
        ptr.classList.add("refreshing");
        setTimeout(function(){
          refreshing = false;
          ptr.classList.remove("refreshing");
          ptr.style.opacity = ""; ptr.style.transform = "";
          if (phone.isConnected) refresh();
        }, reducedMotion() ? 80 : 760);
      } else {
        ptr.style.opacity = ""; ptr.style.transform = "";
      }
      pull = 0;
    }
    vp.addEventListener("touchstart", function(e){
      var t = e.touches[0]; begin(t.clientX, t.clientY, e.target);
    }, {passive:true});
    vp.addEventListener("touchmove", function(e){
      var t = e.touches[0];
      if (move(t.clientX, t.clientY)) e.preventDefault();
    }, {passive:false});
    vp.addEventListener("touchend", finish, {passive:true});
    vp.addEventListener("touchcancel", () => { pull = 0; finish(); }, {passive:true});
    vp.addEventListener("pointerdown", function(e){
      if (e.pointerType === "touch") return;
      begin(e.clientX, e.clientY, e.target);
    }, {passive:true});
    vp.addEventListener("pointermove", function(e){
      if (e.pointerType === "touch") return;
      move(e.clientX, e.clientY);
    }, {passive:true});
    vp.addEventListener("pointerup", function(e){
      if (e.pointerType !== "touch") finish();
    }, {passive:true});
  })();
}
