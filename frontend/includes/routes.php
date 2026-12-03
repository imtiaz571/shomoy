<?php
const SOMOY_PAGE_PATHS = [
    'index' => '/',
    'dashboard' => '/dashboard',
    'profile' => '/records',
    'upload-report' => '/reports/upload',
    'upload-prescription' => '/prescriptions/upload',
    'report-view' => '/records/view',
    'timeline' => '/timeline',
    'medicines' => '/medicines',
    'ai-assistant' => '/assistant',
];

function somoy_page_paths(): array
{
    if (PHP_SAPI !== 'cli-server' || defined('SOMOY_LOCAL_ROUTER') || getenv('VERCEL')) {
        return SOMOY_PAGE_PATHS;
    }

    // Support the standalone PHP preview command without a router script.
    $paths = [];
    foreach (SOMOY_PAGE_PATHS as $page => $path) {
        $paths[$page] = '/' . $page . '.php';
    }
    return $paths;
}

function somoy_page_url(string $page, array $query = []): string
{
    $path = somoy_page_paths()[$page];
    return $query ? $path . '?' . http_build_query($query, '', '&', PHP_QUERY_RFC3986) : $path;
}
