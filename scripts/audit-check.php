<?php
declare(strict_types=1);

namespace Somoy;

if (PHP_SAPI !== 'cli') exit;
require __DIR__ . '/../backend/src/core.php';
require __DIR__ . '/../backend/src/http.php';
require __DIR__ . '/../backend/src/security.php';
require __DIR__ . '/../backend/src/schedule.php';
require __DIR__ . '/../backend/routes/auth.php';

// Use an isolated collection double. Never open the configured health database.
final class SessionFixture
{
    public array $rows = [];
    public function insertOne(array $row): void { $this->rows[$row['_id']] = $row; }
    public function findOne(array $query): ?array {
        $row = $this->rows[$query['_id']] ?? null;
        return $row && $row['expires_at'] > $query['expires_at']['$gt'] ? $row : null;
    }
    public function deleteOne(array $query): void { unset($this->rows[$query['_id']]); }
    public function deleteMany(array $query): void {
        foreach ($this->rows as $key => $row) {
            if ($row['session_id'] === $query['session_id']) unset($this->rows[$key]);
        }
    }
}

function c(string $name): SessionFixture {
    static $collections = [];
    return $collections[$name] ??= new SessionFixture();
}

// Capture the cookie exactly as PHP receives it, without a live HTTP server.
function setcookie(string $name, string $value, array $options): bool {
    $GLOBALS['cookieOptions'] = $options;
    $_COOKIE[$name] = $value;
    return true;
}

function check(bool $ok, string $label): void {
    if (!$ok) throw new \RuntimeException($label);
}

function expectSignedOut(Request $request): void {
    try {
        owner($request);
        throw new \RuntimeException('Unexpected active session');
    } catch (HttpError $e) {
        check($e->status === 401, 'Expected sign-in prompt');
    }
}

$user = ['_id' => 'sample', 'name' => 'Example'];
$router = new Router();
auth_routes($router);
$web = session($user, new Request('POST', '/', [], ['authorization' => 'Session cookie']));
check(str_starts_with($web['access_token'], 'web.'), 'Browser marker');
$cookie = $GLOBALS['cookieOptions'];
check($cookie['secure'] && $cookie['httponly'] && $cookie['samesite'] === 'Strict' && $cookie['path'] === '/', 'Cookie attributes');
$webRequest = new Request('POST', '/api/auth/logout', [], ['authorization' => 'Bearer ' . $web['access_token']]);
check(owner($webRequest) === 'sample', 'Cookie and browser marker');
$secret = $_COOKIE[SESSION_COOKIE];
unset($_COOKIE[SESSION_COOKIE]);
expectSignedOut($webRequest);
$_COOKIE[SESSION_COOKIE] = $secret;
check($router->dispatch($webRequest)->status === 200 && $_COOKIE[SESSION_COOKIE] === '', 'Cookie removal');
$_COOKIE[SESSION_COOKIE] = $secret;
expectSignedOut($webRequest);
unset($_COOKIE[SESSION_COOKIE]);
$requests = [];
foreach (['first', 'second'] as $device) {
    $login = session($user, new Request('POST', '/', [], []));
    $request = new Request('POST', '/api/auth/logout', [], ['authorization' => 'Bearer ' . $login['access_token']]);
    check(owner($request) === 'sample', 'Session identity');
    c('push_subscriptions')->insertOne(['_id' => $device, 'session_id' => session_digest($request)]);
    $requests[] = $request;
}
check($router->dispatch($requests[0])->status === 200, 'Logout response');
expectSignedOut($requests[0]);
check(array_keys(c('push_subscriptions')->rows) === ['second'], 'Per-session reminder cleanup');
check(owner($requests[1]) === 'sample', 'Other device remains signed in');
c('sessions')->rows[session_digest($requests[1])]['expires_at'] = utc_ms(clock_now()->modify('-1 minute'));
expectSignedOut($requests[1]);
$date = '2026-01-04';
$plan = ['starts_on' => $date, 'ends_on' => $date, 'times' => ['07:00','08:00','09:00'],
    'dose_log' => [$date => ['07:00' => 'taken', '08:00' => 'skipped', '09:00' => 'missed']]];
$history = daily_dose_history([$plan], $date, at_dhaka($date, '12:00'));
$today = end($history);
check([$today['taken'], $today['skipped'], $today['missed'], $today['totalActive']] === [1,1,1,3], 'Dose history');
echo "PASS session expiry, revocation, notification isolation and daily dose counts\n";
