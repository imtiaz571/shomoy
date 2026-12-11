<?php
declare(strict_types=1);

// Local development router: `php -S 127.0.0.1:8080 -t frontend api/site.php`.
// Production does the same with vercel.json: page addresses get the app shell, old addresses redirect.
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
$path = is_string($path) ? $path : '/';

if (str_starts_with($path, '/assets/')) {
    return false;
}

$pages = '~^/(?:|about|privacy|terms|sign-in|register|dashboard|documents|medicines|timeline|assistant|family|account|welcome'
    . '|(?:reports|prescriptions)/[^/]+(?:/review|/schedules)?)$~D';
if (preg_match($pages, $path)) {
    require dirname(__DIR__) . '/frontend/index.php';
    exit;
}

// Old page addresses keep working for bookmarks and notification links.
$moved = [
    '/index.php' => '/', '/frontend/index.php' => '/', '/records' => '/documents', '/records/view' => '/documents',
    '/frontend/profile.php' => '/documents', '/frontend/report-view.php' => '/documents',
    '/frontend/dashboard.php' => '/dashboard', '/frontend/timeline.php' => '/timeline',
    '/frontend/medicines.php' => '/medicines', '/frontend/ai-assistant.php' => '/assistant',
    '/frontend/upload-report.php' => '/reports/upload', '/frontend/upload-prescription.php' => '/prescriptions/upload',
    '/auth/signin' => '/sign-in', '/auth/reset' => '/sign-in', '/auth/register' => '/register',
];
$target = $moved[$path] ?? null;
$query = $_GET;
if (preg_match('~^/members/([a-f0-9]{24})/records/?$~iD', $path, $member)) {
    $target = '/documents';
    $query['id'] = strtolower($member[1]);
}
if ($target === null) {
    http_response_code(404);
    exit;
}
header('Location: ' . $target . ($query ? '?' . http_build_query($query) : ''), true, 301);
