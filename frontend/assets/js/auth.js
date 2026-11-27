/**
 * SOMOY Authentication UI Logic (Sign In / Create Account + EN/BN toggle)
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
  const rememberRow = document.getElementById("remember-row");
  const authForm = document.getElementById("auth-form");
  const alertBox = document.getElementById("auth-alert");
  const togglePwdBtn = document.getElementById("toggle-password");
  const togglePwdIcon = document.getElementById("toggle-password-icon");
  const langEnBtn = document.getElementById("lang-en");
  const langBnBtn = document.getElementById("lang-bn");

  let mode = "login";
  let lang = "en";

  const copy = {
    en: {
      loginTab: "Sign in",
      registerTab: "Create account",
      loginHeading: "Welcome back",
      loginSub: "Sign in to check today's medicines and family reports.",
      registerHeading: "Create your family account",
      registerSub: "One place for your parents' reports, prescriptions, and reminders.",
      loginCta: "Sign in",
      registerCta: "Create account",
      heroTitle: "Care for your family, clearly organized in Bangla.",
      heroLead: "Upload blood reports and prescriptions, verify every extracted detail yourself, and keep daily medicine schedules on track.",
    },
    bn: {
      loginTab: "সাইন ইন",
      registerTab: "নতুন অ্যাকাউন্ট",
      loginHeading: "স্বাগতম",
      loginSub: "পরিবারের আজকের ওষুধ ও রিপোর্ট দেখতে সাইন ইন করুন।",
      registerHeading: "পারিবারিক অ্যাকাউন্ট খুলুন",
      registerSub: "মা-বাবা ও প্রিয়জনদের রিপোর্ট, প্রেসক্রিপশন ও ওষুধের সময়সূচি এক জায়গায়।",
      loginCta: "সাইন ইন করুন",
      registerCta: "অ্যাকাউন্ট তৈরি করুন",
      heroTitle: "পরিবারের স্বাস্থ্যসেবা, সহজ বাংলায় ও সুরক্ষিতভাবে।",
      heroLead: "রিপোর্ট ও প্রেসক্রিপশন আপলোড করুন, নিজে যাচাই করে নিশ্চিত করুন এবং প্রতিদিনের ওষুধের রুটিন ঠিক রাখুন।",
    },
  };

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
    tabLogin.textContent = t.loginTab;
    tabRegister.textContent = t.registerTab;
    document.getElementById("hero-title").textContent = t.heroTitle;
    document.getElementById("hero-lead").textContent = t.heroLead;

    if (mode === "login") {
      formHeading.textContent = t.loginHeading;
      formSubtext.textContent = t.loginSub;
      submitBtn.textContent = t.loginCta;
    } else {
      formHeading.textContent = t.registerHeading;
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
    tabLogin.setAttribute("aria-selected", String(!isRegister));
    tabRegister.setAttribute("aria-selected", String(isRegister));

    nameGroup.classList.toggle("d-none", !isRegister);
    nameInput.required = isRegister;
    rememberRow.classList.toggle("d-none", isRegister);
    passwordInput.setAttribute("autocomplete", isRegister ? "new-password" : "current-password");
    renderCopy();
  }

  tabLogin.addEventListener("click", () => setMode("login"));
  tabRegister.addEventListener("click", () => setMode("register"));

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
    togglePwdIcon.className = isHidden ? "bi bi-eye-slash" : "bi bi-eye";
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
      window.location.href = "dashboard.php";
    } catch (err) {
      const msg =
        err.message === "Failed to fetch"
          ? "Cannot reach the SOMOY API server at http://localhost:8000. Start the backend to sign in."
          : err.message;
      showAlert(msg, "error");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = originalLabel;
    }
  });
});
