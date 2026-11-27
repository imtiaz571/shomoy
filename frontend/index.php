<?php
$pageTitle = "SOMOY — Family Healthcare Assistant";
?>
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title><?php echo htmlspecialchars($pageTitle); ?></title>

  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap" rel="stylesheet">
  <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
  <link href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css" rel="stylesheet">
  <link href="assets/css/app.css" rel="stylesheet">
</head>
<body>
  <main class="auth-shell">
    <!-- Left: Brand Story & Verified Care Snapshot -->
    <section class="auth-brand-panel" aria-label="About SOMOY">
      <div class="auth-brand-inner">
        <a href="index.php" class="brand-mark">
          <span class="brand-badge" aria-hidden="true">
            <i class="bi bi-heart-pulse-fill"></i>
          </span>
          <span>
            <span class="brand-name d-block">SOMOY <span lang="bn">সময়</span></span>
            <span class="brand-sub d-block">Family Healthcare Assistant</span>
          </span>
        </a>

        <h1 id="hero-title" class="hero-title">
          Care for your family, clearly organized in Bangla.
        </h1>
        <p id="hero-lead" class="hero-lead">
          Upload blood reports and prescriptions, verify every extracted detail yourself, and keep daily medicine schedules on track.
        </p>

        <!-- Focal Component: Privacy-Safe 3-Step Care Flow -->
        <div class="care-snapshot" aria-label="How SOMOY works">
          <div class="care-snapshot-header">
            <div class="care-person">
              <div class="care-avatar" aria-hidden="true">
                <i class="bi bi-shield-check"></i>
              </div>
              <div>
                <div class="fw-semibold text-white">Verified Care Workflow</div>
                <div class="care-med-meta">You stay in control of every record</div>
              </div>
            </div>
            <span class="verified-pill">
              <i class="bi bi-patch-check-fill" aria-hidden="true"></i>
              Safe by design
            </span>
          </div>

          <div class="care-row">
            <div>
              <div class="care-med-name">1. Upload report or prescription</div>
              <div class="care-med-meta">Photo or scan of any paper document</div>
            </div>
            <span class="care-status-dot taken">
              <i class="bi bi-camera-fill" aria-hidden="true"></i>
              OCR + AI
            </span>
          </div>

          <div class="care-row">
            <div>
              <div class="care-med-name">2. Review &amp; confirm</div>
              <div class="care-med-meta">Nothing is saved until you verify it</div>
            </div>
            <span class="care-status-dot taken">
              <i class="bi bi-check-circle-fill" aria-hidden="true"></i>
              Human check
            </span>
          </div>

          <div class="care-row">
            <div>
              <div class="care-med-name">3. Bangla guide &amp; reminders</div>
              <div class="care-med-meta">Simple explanations, timeline &amp; daily doses</div>
            </div>
            <span class="care-status-dot upcoming">
              <i class="bi bi-bell-fill" aria-hidden="true"></i>
              Daily care
            </span>
          </div>
        </div>
      </div>

      <p class="brand-footer-note mb-0">
        Nothing read from a report or prescription is saved until you review and confirm it against your paper copy.
      </p>
    </section>

    <!-- Right: Sign In / Create Account Form -->
    <section class="auth-form-panel" aria-label="Account access">
      <div class="auth-topbar">
        <span class="d-lg-none fw-bold fs-5 text-dark">SOMOY <span lang="bn">সময়</span></span>
        <div class="ms-auto lang-toggle" role="group" aria-label="Language selection">
          <button type="button" id="lang-en" class="lang-btn active">English</button>
          <button type="button" id="lang-bn" class="lang-btn" lang="bn">বাংলা</button>
        </div>
      </div>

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

        <h2 id="auth-heading" class="auth-heading">Welcome back</h2>
        <p id="auth-subtext" class="auth-subtext">
          Sign in to check today's medicines and family reports.
        </p>

        <div id="auth-alert" class="auth-alert d-none" role="alert" aria-live="polite"></div>

        <form id="auth-form" novalidate>
          <div id="name-field-group" class="mb-3 d-none">
            <label for="auth-name" class="form-label">Full name</label>
            <input
              type="text"
              class="form-control"
              id="auth-name"
              name="name"
              placeholder="e.g. Nusrat Jahan"
              autocomplete="name"
            >
          </div>

          <div class="mb-3">
            <label for="auth-email" class="form-label">Email address</label>
            <input
              type="email"
              class="form-control"
              id="auth-email"
              name="email"
              placeholder="name@example.com"
              autocomplete="email"
              required
            >
          </div>

          <div class="mb-3">
            <label for="auth-password" class="form-label">Password</label>
            <div class="password-wrap">
              <input
                type="password"
                class="form-control"
                id="auth-password"
                name="password"
                placeholder="Enter your password"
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

          <div id="remember-row" class="d-flex justify-content-between align-items-center mb-4">
            <div class="form-check">
              <input class="form-check-input" type="checkbox" id="remember-me" checked>
              <label class="form-check-label small text-secondary" for="remember-me">
                Keep me signed in
              </label>
            </div>
            <span class="small text-secondary">Demo: demo@somoy.ai</span>
          </div>

          <button type="submit" id="auth-submit" class="btn btn-somoy w-100">
            Sign in
          </button>
        </form>
      </div>

      <p class="disclaimer-box">
        SOMOY explains and organizes your confirmed medical records. It does not diagnose conditions or recommend medicine dose changes. Always consult a qualified doctor.
      </p>
    </section>
  </main>

  <script src="assets/js/api.js"></script>
  <script src="assets/js/auth.js"></script>
</body>
</html>
