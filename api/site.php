<?php
$frontend = dirname(__DIR__) . '/frontend';
require_once $frontend . '/includes/routes.php';

if (PHP_SAPI === 'cli-server' && !getenv('VERCEL')) {
    define('SOMOY_LOCAL_ROUTER', true);
    $path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
    if (is_string($path) && str_starts_with($path, '/assets/')) {
        return false;
    }
    $requestedPage = array_search($path, SOMOY_PAGE_PATHS, true);
    if ($requestedPage === false && is_string($path)
        && preg_match('~^/(?:frontend/)?([a-z-]+)\.php$~D', $path, $legacy)
        && isset(SOMOY_PAGE_PATHS[$legacy[1]])) {
        header('Location: ' . somoy_page_url($legacy[1], $_GET), true, 308);
        exit;
    }
} else {
    $requestedPage = $_GET['__somoy_page'] ?? '';
}

if (!is_string($requestedPage) || !isset(SOMOY_PAGE_PATHS[$requestedPage])) {
    http_response_code(404);
    exit;
}
require $frontend . '/' . $requestedPage . '.php';
