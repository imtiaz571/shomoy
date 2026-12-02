<?php $page = 'dashboard'; $id = ''; ?>
<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<?php require __DIR__ . '/includes/api-base.php'; ?>
<title>Family dashboard | SOMOY</title>
<link rel="stylesheet" href="assets/css/app.css"><link rel="stylesheet" href="assets/css/dashboard.css">
</head><body>
<header class="top"><a class="wordmark" href="dashboard.php">Somoy</a><button class="quiet" id="logout">Sign out</button></header>
<div class="workspace">
<?php require __DIR__ . '/includes/navigation.php'; ?>

<main><header class="household-cover"><div><h1>Your family,<br>in one place.</h1><p>Choose whose records you want to manage.</p></div></header>
<div class="directory-heading"><h2>Family members</h2><button class="primary" id="add">Add family member</button></div>
<section aria-label="Family members"><p id="status" role="status">Loading family members…</p><ul id="members"></ul></section>
</main></div>
<dialog id="editor" aria-labelledby="form-title"><form id="member-form">
<h2 id="form-title">Add a family member</h2><label for="member">Family member’s name</label>
<input id="member" name="member" required maxlength="120" autocomplete="off" autofocus>
<p id="save-error" role="alert"></p><div class="actions"><button type="button" id="cancel" class="quiet">Cancel</button><button class="primary" type="submit">Save member</button></div>
</form></dialog>
<script src="assets/js/api.js"></script><script src="assets/js/dashboard.js"></script></body></html>

