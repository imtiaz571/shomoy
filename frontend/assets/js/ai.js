const assistantCopy = {
  en: {
    intro: "Ask about confirmed reports and prescriptions, or prepare questions for your doctor.",
    privacy: "When Gemini is available, questions you submit as the profile owner and the names of confirmed tests and medicines may be sent to Google Gemini. SOMOY doesn’t attach stored results or files.",
    gemini: "Matched with Google Gemini",
    field: "Your question", submit: "Ask about records", loading: "Checking confirmed records…",
    error: "Couldn’t check the records. Try again in a moment.", source: "Open confirmed record",
    timing: "Recorded timing", range: "Printed range", meal: "Recorded meal instructions",
    prompts: ["Show the latest results", "List confirmed medicines", "What should I ask my doctor?"],
  },
  bn: {
    intro: "যাচাই করা রিপোর্ট ও প্রেসক্রিপশন সম্পর্কে জানতে বা চিকিৎসকের জন্য প্রশ্ন তৈরি করতে এখানে লিখুন।",
    privacy: "Gemini চালু থাকলে, প্রোফাইলের মালিকের পাঠানো প্রশ্ন এবং যাচাই করা পরীক্ষা ও ওষুধের নাম Google Gemini-তে যেতে পারে। SOMOY সংরক্ষিত ফলাফল বা ফাইল পাঠায় না।",
    gemini: "Google Gemini দিয়ে মিল খোঁজা হয়েছে",
    field: "আপনার প্রশ্ন", submit: "নথি সম্পর্কে জিজ্ঞেস করুন", loading: "যাচাই করা নথি দেখা হচ্ছে…",
    error: "নথি দেখা যায়নি। একটু পরে আবার চেষ্টা করুন।", source: "যাচাই করা নথি খুলুন",
    timing: "লেখা সময়", range: "রিপোর্টে দেওয়া সীমা", meal: "খাবারের সঙ্গে ওষুধ খাওয়ার লেখা নির্দেশ",
    prompts: ["সর্বশেষ রিপোর্ট দেখান", "যাচাই করা ওষুধ দেখান", "চিকিৎসকের কাছে কী জিজ্ঞেস করব?"],
  },
};

function renderAssistantAnswer(results, question, reply, language) {
  const copy = assistantCopy[language];
  results.lang = language;
  results.replaceChildren();
  node("p", question, results).className = "assistant-question";
  node("p", reply.message, results);
  if (reply.provider === "Google Gemini") node("p", copy.gemini, results);
  if (reply.doctor_questions.length) {
    const list = node("ul", undefined, results);
    reply.doctor_questions.forEach(prompt => node("li", prompt, list));
  }
  for (const entry of reply.entries) {
    const section = node("section", undefined, results);
    section.className = "assistant-entry";
    node("h2", entry.label, section);
    node("p", entry.value, section).className = "assistant-value";
    if (entry.explanation) node("p", entry.explanation, section);
    if (entry.detail) node("p", (entry.kind === "prescription" ? copy.timing : copy.range) + " · " + entry.detail, section);
    if (entry.meal_instruction) node("p", copy.meal + " · " + entry.meal_instruction, section);
    if (entry.comparison) node("p", entry.comparison, section);
    link(copy.source + " · " + entry.recorded_on, url("report-view", entry.record_id), section);
  }
}

function showAssistant() {
  const form = node("form");
  form.className = "assistant-search";
  const languageLabel = node("label", "Answer language / উত্তরের ভাষা", form);
  const selector = node("select", undefined, languageLabel);
  selector.append(new Option("বাংলা", "bn"), new Option("English", "en"));
  selector.value = localStorage.getItem("somoy_assistant_language") === "en" ? "en" : "bn";
  const localized = node("div", undefined, form);
  localized.className = "assistant-fields";
  const intro = node("p", undefined, localized);
  const privacy = node("p", undefined, localized);
  const label = node("label", undefined, localized);
  label.htmlFor = "assistant-question";
  const input = node("input", undefined, localized);
  input.id = "assistant-question";
  input.required = true;
  input.maxLength = 320;
  const suggestions = node("div", undefined, localized);
  suggestions.className = "search-suggestions";
  const submit = node("button", undefined, localized);
  submit.className = "primary";
  const status = node("p");
  status.className = "assistant-status";
  status.setAttribute("role", "status");
  const results = node("section");
  results.className = "assistant-results";
  results.setAttribute("aria-live", "polite");

  function localize() {
    const language = selector.value;
    const copy = assistantCopy[language];
    localized.lang = language;
    status.lang = language;
    intro.textContent = copy.intro;
    privacy.textContent = copy.privacy;
    label.textContent = copy.field;
    submit.textContent = copy.submit;
    suggestions.replaceChildren();
    for (const prompt of copy.prompts) {
      const button = node("button", prompt, suggestions);
      button.type = "button";
      button.onclick = () => { input.value = prompt; form.requestSubmit(); };
    }
  }
  selector.onchange = () => {
    localStorage.setItem("somoy_assistant_language", selector.value);
    localize();
  };
  localize();

  form.onsubmit = async event => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question || submit.disabled) return;
    const language = selector.value;
    submit.disabled = selector.disabled = true;
    results.replaceChildren();
    status.textContent = assistantCopy[language].loading;
    try {
      const reply = await SOMOY_API.request(apiPath + "/assistant", {
        method: "POST", body: JSON.stringify({question, language}),
      });
      renderAssistantAnswer(results, question, reply, language);
      status.textContent = "";
    } catch (error) {
      if ([401, 403].includes(error.status)) return signOut();
      status.textContent = assistantCopy[language].error;
    } finally {
      submit.disabled = selector.disabled = false;
    }
  };
}
