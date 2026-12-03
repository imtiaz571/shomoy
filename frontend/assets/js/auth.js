/**
 * SOMOY Authentication UI Logic (Sign In / Create Account, EN/BN, Cinema Dark)
 */
document.addEventListener("DOMContentLoaded", () => {
  const tabLogin = document.getElementById("tab-login");
  const tabRegister = document.getElementById("tab-register");
  const nameGroup = document.getElementById("name-field-group");
  const nameInput = document.getElementById("auth-name");
  const emailInput = document.getElementById("auth-email");
  const passwordInput = document.getElementById("auth-password");
  const submitBtn = document.getElementById("auth-submit");
  const formHeading = document.getElementById("auth-heading");
  const formSubtext = document.getElementById("auth-subtext");
  const disclaimerEl = document.getElementById("auth-disclaimer");
  const authForm = document.getElementById("auth-form");
  const alertBox = document.getElementById("auth-alert");
  const togglePwdBtn = document.getElementById("toggle-password");
  const togglePwdIcon = document.getElementById("toggle-password-icon");
  const langEnBtn = document.getElementById("lang-en");
  const langBnBtn = document.getElementById("lang-bn");
  const themeToggle = document.getElementById("theme-toggle");
  const themeIcon = document.getElementById("theme-icon");

  let mode = "login";
  let lang = "en";

  const copy = {
    en: {
      loginTab: "Sign in",
      registerTab: "Create an account",
      loginHeading: 'Welcome back.',
      loginSub: "Sign in to manage your family’s records.",
      registerHeading: 'Create your SOMOY account',
      registerSub: "Organize your family's reports and prescriptions in one place.",
      loginCta: "Sign in to household",
      registerCta: "Create account",
      disclaimer: "SOMOY organizes your confirmed medical records. It does not diagnose or change doses.",
    },
    bn: {
      loginTab: "সাইন ইন",
      registerTab: "নতুন অ্যাকাউন্ট",
      loginHeading: '<span class="serif-accent">স্বাগতম</span>',
      loginSub: "পরিবারের স্বাস্থ্য তথ্য ও প্রতিদিনের ওষুধের রুটিন।",
      registerHeading: 'নতুন <span class="serif-accent">অ্যাকাউন্ট</span>',
      registerSub: "পরিবারের রিপোর্ট ও প্রেসক্রিপশন এক জায়গায় গুছিয়ে রাখুন।",
      loginCta: "সাইন ইন করুন",
      registerCta: "অ্যাকাউন্ট তৈরি করুন",
      disclaimer: "সময় আপনার নিশ্চিত করা স্বাস্থ্য তথ্য গুছিয়ে রাখে। এটি রোগ নির্ণয় বা ডোজ পরিবর্তন করে না।",
    },
  };

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("somoy_theme", theme);
    const isDark = theme === "dark";
    themeIcon.textContent = isDark ? "☼" : "◐";
    themeToggle.setAttribute("aria-label", isDark ? "Switch to light mode" : "Switch to dark mode");
  }

  applyTheme(localStorage.getItem("somoy_theme") || "light");

  themeToggle.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme");
    applyTheme(current === "dark" ? "light" : "dark");
  });

  function showAlert(message, type = "error") {
    alertBox.textContent = message;
    alertBox.className = `auth-alert ${type}`;
    alertBox.classList.remove("d-none");
  }

  function clearAlert() {
    alertBox.classList.add("d-none");
    alertBox.textContent = "";
  }

  function renderCopy() {
    const t = copy[lang];
    document.documentElement.lang = lang;
    const bn = lang === "bn";
    document.getElementById("name-label").textContent = bn ? "পুরো নাম" : "Full name";
    document.getElementById("email-label").textContent = bn ? "ইমেইল ঠিকানা" : "Email address";
    document.getElementById("password-label").textContent = bn ? "পাসওয়ার্ড" : "Password";
    document.getElementById("cover-caption").textContent = bn ? "আপনার পরিবারের স্বাস্থ্য নথি।" : "Your family’s health records.";
    document.getElementById("mode-prompt").textContent = mode === "login"
      ? (bn ? "সময়ে নতুন?" : "New to Somoy?") : (bn ? "আগেই অ্যাকাউন্ট আছে?" : "Already have an account?");
    tabLogin.textContent = t.loginTab;
    tabRegister.textContent = t.registerTab;
    disclaimerEl.textContent = t.disclaimer;

    if (mode === "login") {
      formHeading.innerHTML = t.loginHeading;
      formSubtext.textContent = t.loginSub;
      submitBtn.textContent = t.loginCta;
    } else {
      formHeading.innerHTML = t.registerHeading;
      formSubtext.textContent = t.registerSub;
      submitBtn.textContent = t.registerCta;
    }
  }

  function setMode(nextMode) {
    mode = nextMode;
    clearAlert();
    const isRegister = mode === "register";
    tabLogin.classList.toggle("active", !isRegister);
    tabRegister.classList.toggle("active", isRegister);
    tabLogin.hidden = !isRegister;
    tabRegister.hidden = isRegister;

    nameGroup.classList.toggle("d-none", !isRegister);
    nameInput.required = isRegister;
    passwordInput.setAttribute("autocomplete", isRegister ? "new-password" : "current-password");
    renderCopy();
  }

  tabLogin.addEventListener("click", () => setMode("login"));
  tabRegister.addEventListener("click", () => setMode("register"));
  setMode("login");

  langEnBtn.addEventListener("click", () => {
    lang = "en";
    langEnBtn.classList.add("active");
    langBnBtn.classList.remove("active");
    renderCopy();
  });

  langBnBtn.addEventListener("click", () => {
    lang = "bn";
    langBnBtn.classList.add("active");
    langEnBtn.classList.remove("active");
    renderCopy();
  });

  togglePwdBtn.addEventListener("click", () => {
    const isHidden = passwordInput.type === "password";
    passwordInput.type = isHidden ? "text" : "password";
    togglePwdIcon.textContent = isHidden ? "Hide" : "Show";
    togglePwdBtn.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
  });

  authForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearAlert();

    const email = emailInput.value.trim();
    const password = passwordInput.value;
    const name = nameInput.value.trim();

    if (!email || !password || (mode === "register" && !name)) {
      showAlert("Please complete all required fields.");
      return;
    }

    submitBtn.disabled = true;
    const originalLabel = submitBtn.textContent;
    submitBtn.textContent = mode === "login" ? "Signing in..." : "Creating account...";

    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload = mode === "login" ? { email, password } : { name, email, password };
      const data = await SOMOY_API.request(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      SOMOY_API.setSession(data.access_token, data.user);
      showAlert("Signed in. Opening your family dashboard...", "success");
      window.location.href = somoyPageUrl("dashboard");
    } catch (err) {
      const msg =
        err.message === "Failed to fetch"
          ? "Cannot reach Somoy. Check your connection and try again."
          : err.message;
      showAlert(msg, "error");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = originalLabel;
    }
  });
});
