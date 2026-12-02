<?php
$pages = [
    'index', 'dashboard', 'profile', 'upload-report', 'upload-prescription',
    'report-view', 'timeline', 'medicines', 'ai-assistant',
];
$requestedPage = $_GET['__somoy_page'] ?? '';
if (!in_array($requestedPage, $pages, true)) {
    http_response_code(404);
    exit;
}
require dirname(__DIR__) . '/frontend/' . $requestedPage . '.php';
