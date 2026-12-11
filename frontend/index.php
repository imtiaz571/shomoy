<?php
declare(strict_types=1);

// Local development entry point. Production serves frontend/index.html as a
// static file; here the same page is sent with the local API address filled in.
$apiBase = rtrim(trim((string) getenv('SOMOY_API_BASE')), '/');
if ($apiBase === '' && PHP_SAPI === 'cli-server' && !getenv('VERCEL')) {
    $apiBase = 'http://127.0.0.1:8000';
}

header('Content-Type: text/html; charset=UTF-8');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');
header("Content-Security-Policy: frame-ancestors 'none'; base-uri 'self'; object-src 'none'");

echo str_replace(
    '<meta name="somoy-api-base" content="" />',
    '<meta name="somoy-api-base" content="' . htmlspecialchars($apiBase, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '" />',
    (string) file_get_contents(__DIR__ . '/index.html')
);
