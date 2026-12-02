<?php
$configuredApiBase = trim((string) getenv('SOMOY_API_BASE'));
$apiBase = $configuredApiBase !== ''
    ? rtrim($configuredApiBase, '/')
    : (PHP_SAPI === 'cli-server' && !getenv('VERCEL') ? 'http://127.0.0.1:8000' : '');
?>
<?php if ($apiBase !== ''): ?>
<meta name="somoy-api-base" content="<?= htmlspecialchars($apiBase, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') ?>">
<?php endif ?>
