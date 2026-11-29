<?php
$pageTitle = "SOMOY — Sign in";
?>
<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title><?php echo htmlspecialchars($pageTitle); ?></title>

  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&family=Hind+Siliguri:wght@400;500;600;700&family=Newsreader:ital,wght@1,400&display=swap" rel="stylesheet">
  <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
  <link href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css" rel="stylesheet">
  <link href="assets/css/app.css" rel="stylesheet">
</head>
<body>
  <header class="somoy-header">
    <a href="index.php" class="brand-lockup">
      <span class="brand-dot" aria-hidden="true">
        <i class="bi bi-heart-pulse-fill"></i>
      </span>
      <span class="brand-title">SOMOY <span lang="bn">সময়</span></span>
    </a>

    <div class="header-controls">
      <div class="pill-group" role="group" aria-label="Language selection">
        <button type="button" id="lang-en" class="pill-btn active">English</button>
        <button type="button" id="lang-bn" class="pill-btn" lang="bn">বাংলা</button>
      </div>
      <button
        type="button"
        id="theme-toggle"
        class="icon-pill-btn"
        aria-label="Switch to dark mode"
        title="Toggle theme"
      >
        <i id="theme-icon" class="bi bi-moon" aria-hidden="true"></i>
      </button>
    </div>
  </header>

  <main class="auth-center">
    <div class="auth-wrap">
      <div class="auth-card">
        <div class="auth-tabs" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            id="tab-login"
            class="auth-tab active"
            role="tab"
            aria-selected="true"
          >
            Sign in
          </button>
          <button
            type="button"
            id="tab-register"
            class="auth-tab"
            role="tab"
            aria-selected="false"
          >
            Create account
          </button>
        </div>

        <h1 id="auth-heading" class="card-h2">
          Welcome <span class="serif-accent">back</span>
        </h1>
        <p id="auth-subtext" class="card-sub">
          Family healthcare records and daily medicine care.
        </p>

        <div id="auth-alert" class="auth-alert d-none" role="alert" aria-live="polite"></div>

        <form id="auth-form" novalidate>
          <div id="name-field-group" class="mb-3 d-none">
            <label for="auth-name" class="field-label">Full name</label>
            <input
              type="text"
              class="pill-input"
              id="auth-name"
              name="name"
              placeholder="Nusrat Jahan"
              autocomplete="name"
            >
          </div>

          <div class="mb-3">
            <label for="auth-email" class="field-label">Email</label>
            <input
              type="email"
              class="pill-input"
              id="auth-email"
              name="email"
              placeholder="name@example.com"
              autocomplete="email"
              required
            >
          </div>

          <div class="mb-4">
            <label for="auth-password" class="field-label">Password</label>
            <div class="password-wrap">
              <input
                type="password"
                class="pill-input"
                id="auth-password"
                name="password"
                placeholder="Enter password"
                autocomplete="current-password"
                minlength="6"
                required
              >
              <button
                type="button"
                id="toggle-password"
                class="password-toggle"
                aria-label="Show password"
              >
                <i id="toggle-password-icon" class="bi bi-eye" aria-hidden="true"></i>
              </button>
            </div>
          </div>

          <button type="submit" id="auth-submit" class="btn-ink-pill">
            Sign in
          </button>
        </form>
      </div>

      <p id="auth-disclaimer" class="disclaimer-text">
        SOMOY organizes your confirmed medical records. It does not diagnose or change doses.
      </p>
    </div>
  </main>

  <script src="assets/js/api.js"></script>
  <script src="assets/js/auth.js"></script>
</body>
</html>
