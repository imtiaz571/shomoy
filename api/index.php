<?php
declare(strict_types=1);

// The SOMOY API (Vercel function; vercel.json rewrites /api/* here).
// Locally: php -S 127.0.0.1:8000 api/index.php
require dirname(__DIR__) . '/backend/app.php';

Somoy\serve();
