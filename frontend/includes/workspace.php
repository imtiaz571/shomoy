<?php
$titles = [
    'profile' => 'Document history',
    'upload-report' => 'Upload a lab report',
    'upload-prescription' => 'Upload a prescription',
    'report-view' => 'Check the document details',
    'timeline' => 'Health timeline',
    'medicines' => 'Medicine schedule',
    'ai-assistant' => 'Record assistant',
];
$title = $titles[$page];
$id = is_string($_GET['id'] ?? null) ? $_GET['id'] : '';
?>
<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<?php require __DIR__ . '/api-base.php'; ?>
<?php require __DIR__ . '/fonts.php'; ?>
<title><?= $title ?> | SOMOY</title>
<link rel="stylesheet" href="/assets/css/app.css"><link rel="stylesheet" href="/assets/css/dashboard.css"><link rel="stylesheet" href="/assets/css/workspace.css">
</head><body data-page="<?= $page ?>">
<header class="top"><?php require __DIR__ . '/wordmark.php'; ?><button class="quiet" id="logout">Sign out</button></header>
<div class="workspace">
<?php require __DIR__ . '/navigation.php'; ?>

<main>
  <section class="record-owner"><div><p class="eyebrow">Record for</p><h2 id="owner-name">Family member</h2></div>
    <label>Switch member<select id="person" disabled><option>Loading…</option></select></label></section>
  <h1><?= $title ?></h1><p id="notice" role="status">Loading profile…</p><section id="content" hidden></section>
</main></div>
<script src="/assets/js/api.js"></script>
<?php if ($page === 'medicines'): ?><script src="/assets/js/medicine-schedule.js"></script><?php endif; ?>
<?php if ($page === 'ai-assistant'): ?><script src="/assets/js/ai.js"></script><?php endif; ?>
<?php if ($page === 'timeline'): ?>
<script src="/assets/js/timeline.js"></script>
<?php endif; ?>
<script src="/assets/js/workspace.js"></script></body></html>

