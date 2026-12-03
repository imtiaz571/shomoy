<?php $page = 'dashboard'; $id = ''; ?>
<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<?php require __DIR__ . '/includes/api-base.php'; ?>
<?php require __DIR__ . '/includes/fonts.php'; ?>
<title>Family dashboard | SOMOY</title>
<link rel="stylesheet" href="/assets/css/app.css"><link rel="stylesheet" href="/assets/css/dashboard.css">
</head><body>
<header class="top"><?php require __DIR__ . '/includes/wordmark.php'; ?><button class="quiet" id="logout">Sign out</button></header>
<div class="workspace">
<?php require __DIR__ . '/includes/navigation.php'; ?>

<main><header class="household-cover"><div><h1>Your family,<br>in one place.</h1><p>Choose whose records you want to manage.</p></div></header>
<div class="directory-heading"><h2>Family members</h2><button class="primary" id="add">Add family member</button></div>
<p id="dashboard-reminders" role="status"></p>
<section aria-label="Family members"><p id="status" role="status">Loading family members…</p><ul id="members"></ul></section>
<details id="account-sharing"><summary>Your SOMOY account ID</summary>
<p>Give this ID to a profile owner if they want to share a profile with you.</p>
<div class="profile-actions"><input id="account-id" aria-label="SOMOY account ID" readonly><button type="button" id="copy-account-id" class="quiet">Copy ID</button></div>
<p id="account-feedback" role="status"></p></details>
<details id="archived"><summary>Removed profiles</summary><p id="archive-feedback" role="status"></p><ul id="archived-members"></ul></details>
</main></div>
<dialog id="editor" aria-labelledby="form-title"><form id="member-form">
<h2 id="form-title">Add a family member</h2><label for="member">Family member’s name</label>
<input id="member" name="member" required maxlength="120" autocomplete="off" autofocus>
<label for="relationship">Relationship (optional)</label><input id="relationship" name="relationship" maxlength="60">
<label for="birth-date">Date of birth (optional)</label><input id="birth-date" name="birth_date" type="date">
<label for="gender">Gender (optional)</label><input id="gender" name="gender" maxlength="60">
<p id="save-error" role="alert"></p><div class="actions"><button type="button" id="cancel" class="quiet">Cancel</button><button class="primary" type="submit">Save member</button></div>
</form></dialog>
<dialog id="share-dialog" aria-labelledby="share-heading"><form id="share-form">
<h2 id="share-heading">Profile access</h2>
<p>A viewer can read this profile’s details, confirmed documents and their originals, and medicine schedules. Give access only to a person you trust.</p>
<label for="viewer-account">Viewer’s SOMOY account ID</label>
<input id="viewer-account" name="account_id" maxlength="24" pattern="[A-Fa-f0-9]{24}" required autocomplete="off">
<p id="share-feedback" role="status"></p><div class="actions"><button type="button" id="close-share" class="quiet">Close</button><button class="primary" type="submit">Grant read-only access</button></div>
</form><h3>People with access</h3><ul id="viewers"></ul></dialog>
<dialog id="remove-dialog" aria-labelledby="remove-heading"><form id="remove-form">
<h2 id="remove-heading">Remove profile?</h2>
<p>This hides the profile and its records from active views, pauses its reminders, and revokes viewer access. You can restore the profile from Removed profiles.</p>
<p id="remove-feedback" role="alert"></p><div class="actions"><button id="cancel-remove" type="button" class="quiet">Cancel</button><button class="primary" type="submit">Remove profile</button></div>
</form></dialog>
<script src="/assets/js/api.js"></script><script src="/assets/js/dashboard.js"></script></body></html>

