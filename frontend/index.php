<?php
header('Cache-Control: public, max-age=0, s-maxage=3600');
?>
<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<?php require __DIR__ . '/includes/api-base.php'; ?>
<?php require __DIR__ . '/includes/fonts.php'; ?>
<title>Sign in | SOMOY</title><link rel="stylesheet" href="/assets/css/app.css">
</head><body class="access-page">
<header class="top"><?php $wordmarkDestination = 'index'; require __DIR__ . '/includes/wordmark.php'; ?>
<div class="controls"><div class="language-switch" role="group" aria-label="Language"><button id="lang-en" class="active" type="button">English</button><button id="lang-bn" type="button" lang="bn">বাংলা</button></div>
<button id="theme-toggle" class="theme-switch" type="button" aria-label="Switch to dark mode"><span id="theme-icon" aria-hidden="true">◐</span></button></div></header>
<main class="access-layout">
<figure class="book-cover"><img src="/assets/images/family-care-720.webp"
  srcset="/assets/images/family-care-360.webp 360w, /assets/images/family-care-720.webp 720w, /assets/images/family-care.webp 1050w"
  sizes="(max-width: 740px) calc(64vw - 21px), (max-width: 1650px) 33vw, 550px"
  width="1050" height="1312" alt="A daughter and her mother reading a family record book together." fetchpriority="high">
<figcaption id="cover-caption">Your family’s<br>health records.</figcaption></figure>
<section class="access-panel" aria-labelledby="auth-heading">
<div class="auth"><h1 id="auth-heading">Welcome back.</h1><p id="auth-subtext" class="subtitle">Sign in to manage your family’s records.</p>
<div id="auth-alert" class="d-none" role="alert"></div>
<form id="auth-form"><label id="name-field-group" class="field d-none"><span id="name-label">Full name</span><input id="auth-name" name="name" autocomplete="name"></label>
<label class="field"><span id="email-label">Email address</span><input id="auth-email" type="email" name="email" autocomplete="email" placeholder="name@example.com" required></label>
<div class="field"><label id="password-label" for="auth-password">Password</label><div class="password-wrap"><input id="auth-password" name="password" type="password" autocomplete="current-password" required>
<button type="button" id="toggle-password" aria-label="Show password"><span id="toggle-password-icon">Show</span></button></div></div>
<button class="primary" type="submit" id="auth-submit">Sign in to household</button></form>
<div class="mode-switch"><span id="mode-prompt">New to Somoy?</span> <button type="button" id="tab-register">Create an account</button><button type="button" id="tab-login" hidden>Sign in</button></div>
</div></section></main>
<footer class="access-foot"><p id="auth-disclaimer">Somoy organizes your confirmed medical records.</p></footer>
<script src="/assets/js/api.js"></script><script src="/assets/js/auth.js"></script></body></html>

