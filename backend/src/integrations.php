<?php
declare(strict_types=1);

namespace Somoy;

use DateTimeImmutable;

// ---------------------------------------------------------------------------------------------
// Firebase sign-in
// ---------------------------------------------------------------------------------------------

function firebase_api_key(): string
{
    $key = trim(env('SOMOY_FIREBASE_API_KEY'));
    return preg_match('~^AIza[0-9A-Za-z_-]{35}$~D', $key) ? $key : '';
}

/** @return array{0: string, 1: string, 2: string} Firebase uid, email, display name */
function verified_firebase_user(string $idToken): array
{
    $key = firebase_api_key();
    if ($key === '') {
        fail(503, 'Firebase sign-in is unavailable.');
    }
    try {
        [$status, $body] = http_request('https://identitytoolkit.googleapis.com/v1/accounts:lookup?' . http_build_query(['key' => $key]),
            'POST', json_encode(['idToken' => $idToken]), ['Content-Type' => 'application/json'], 8, 65536);
    } catch (HttpFailure) {
        fail(503, 'Firebase sign-in is temporarily unavailable.');
    }
    if (in_array($status, [400, 401, 404], true)) {
        fail(401, 'Your Firebase sign-in expired. Sign in again.');
    }
    $users = $status >= 200 && $status < 300 ? (json_decode($body, true)['users'] ?? null) : null;
    if (!is_array($users) || count($users) !== 1 || !is_array($users[0] ?? null)) {
        fail(503, 'Firebase sign-in is temporarily unavailable.');
    }
    $user = $users[0];
    $uid = $user['localId'] ?? null;
    $email = $user['email'] ?? null;
    if (!empty($user['disabled']) || !is_string($uid) || strlen($uid) < 1 || strlen($uid) > 128 || !is_string($email)) {
        fail(401, 'This Firebase account cannot sign in.');
    }
    if (($user['emailVerified'] ?? null) !== true) {
        fail(403, 'Verify your email address before signing in.');
    }
    $email = mb_strtolower(strip($email));
    if (clen($email) < 3 || clen($email) > 254) {
        fail(401, 'This Firebase account cannot sign in.');
    }
    $name = $user['displayName'] ?? null;
    return [$uid, $email, is_string($name) ? mb_substr(strip($name), 0, 120) : ''];
}

// ---------------------------------------------------------------------------------------------
// Google Calendar
// ---------------------------------------------------------------------------------------------

const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
const CALENDAR_API = 'https://www.googleapis.com/calendar/v3';
const CALENDAR_TOKEN_URL = 'https://oauth2.googleapis.com/token';

final class CalendarError extends \Exception
{
    public function __construct(public int $status = 0)
    {
        parent::__construct("Calendar error $status");
    }
}

function calendar_config(): ?array
{
    $values = [];
    foreach (['CLIENT_ID', 'CLIENT_SECRET', 'REDIRECT_URI', 'TOKEN_KEY'] as $name) {
        $values[] = trim(env("SOMOY_CALENDAR_$name"));
    }
    if (in_array('', $values, true)) {
        return null;
    }
    $key = b64_key_decode($values[3]);
    if ($key === false || strlen($key) !== 32) {
        return null;
    }
    return ['client_id' => $values[0], 'client_secret' => $values[1], 'redirect_uri' => $values[2], 'key' => $key];
}

function seal_token(array $config, mixed $profileId, string $token): \MongoDB\BSON\Binary
{
    $nonce = random_bytes(12);
    return binary($nonce . aes_gcm_seal($config['key'], $nonce, $token, (string)$profileId));
}

function open_token(array $config, array $binding): string
{
    $sealed = (string)bytes_of($binding['token'] ?? null);
    $token = aes_gcm_open($config['key'], substr($sealed, 0, 12), substr($sealed, 12), (string)$binding['_id']);
    if ($token === false) {
        throw new CalendarError();
    }
    return $token;
}

function calendar_json(string $url, string $method = 'GET', ?string $token = null, ?array $body = null, ?array $form = null): array
{
    $headers = ['Accept' => 'application/json'];
    if ($token) {
        $headers['Authorization'] = "Bearer $token";
    }
    $data = null;
    if ($body !== null) {
        $data = json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        $headers['Content-Type'] = 'application/json';
    }
    if ($form !== null) {
        $data = http_build_query($form);
        $headers['Content-Type'] = 'application/x-www-form-urlencoded';
    }
    try {
        [$status, $raw] = http_request($url, $method, $data, $headers, 6);
    } catch (HttpFailure) {
        throw new CalendarError();
    }
    if ($status < 200 || $status >= 300) {
        throw new CalendarError($status);
    }
    if ($raw === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        throw new CalendarError();
    }
    return $decoded;
}

function exchange_token(array $config, array $grant): array
{
    return calendar_json(CALENDAR_TOKEN_URL, 'POST', null, null,
        ['client_id' => $config['client_id'], 'client_secret' => $config['client_secret']] + $grant);
}

/** One event per run of days with the same doses at the same time, keyed by a fingerprint. */
function calendar_events(array $verified, array $plans, DateTimeImmutable $now): array
{
    $days = [];
    $today = today($now);
    foreach ($plans as $plan) {
        if (!t($plan['enabled'])) {
            continue;
        }
        $line = $verified[plan_key($plan['report_id'], $plan['line_index'], $plan['source_version'])];
        $day = max($today, substr($plan['starts_on'], 0, 10));
        $end = substr($plan['ends_on'], 0, 10);
        while (strcmp($day, $end) <= 0) {
            foreach (slots($plan, $day, $now) as $dose) {
                $quantity = t($dose['quantity'] ?? null) ? $dose['quantity'] : ($line['dosage'] ?? null);
                $details = array_filter([$line['label'], $line['value'] ?? null, $quantity, $line['meal_instruction'] ?? null], fn($p) => t($p));
                $days[$dose['at']][$day][] = implode(' · ', $details);
            }
            $day = add_days($day, 1);
        }
    }
    $events = [];
    foreach ($days as $at => $dayEntries) {
        $at = (string)$at;
        ksort($dayEntries, SORT_STRING);
        $ranges = [];
        foreach ($dayEntries as $day => $entries) {
            sort($entries, SORT_STRING);
            $description = implode("\n", $entries);
            $lastIndex = count($ranges) - 1;
            if ($ranges && add_days($ranges[$lastIndex][1], 1) === (string)$day && $ranges[$lastIndex][2] === $description) {
                $ranges[$lastIndex][1] = (string)$day;
            } else {
                $ranges[] = [(string)$day, (string)$day, $description];
            }
        }
        foreach ($ranges as [$first, $last, $description]) {
            $start = at_dhaka($first, $at);
            $until = at_dhaka($last, $at)->setTimezone(utc());
            $entries = explode("\n", $description);
            sort($entries, SORT_STRING);
            $labels = implode(', ', array_map(fn($entry) => explode(' · ', $entry)[0], $entries));
            $event = ['summary' => mb_substr("ওষুধ খান: $labels · Take: $labels", 0, 250), 'description' => $description,
                'start' => ['dateTime' => iso($start), 'timeZone' => 'Asia/Dhaka'],
                'end' => ['dateTime' => iso($start->modify('+5 minutes')), 'timeZone' => 'Asia/Dhaka'],
                'reminders' => ['useDefault' => false, 'overrides' => [['method' => 'popup', 'minutes' => 0]]]];
            if ($first !== $last) {
                $event['recurrence'] = ['RRULE:FREQ=DAILY;UNTIL=' . $until->format('Ymd\THis\Z')];
            }
            $fingerprint = hash('sha256', py_json($event, true, true));
            $event['extendedProperties'] = ['private' => ['somoySchedule' => $fingerprint]];
            $events[$fingerprint] = $event;
        }
    }
    return $events;
}

function sync_events(string $calendarId, string $token, array $desired): void
{
    $url = CALENDAR_API . '/calendars/' . rawurlencode($calendarId) . '/events';
    $pageToken = '';
    $existing = [];
    do {
        $params = ['maxResults' => 250, 'fields' => 'nextPageToken,items(id,extendedProperties)'];
        if ($pageToken !== '') {
            $params['pageToken'] = $pageToken;
        }
        $page = calendar_json("$url?" . http_build_query($params), 'GET', $token);
        array_push($existing, ...($page['items'] ?? []));
        $pageToken = (string)($page['nextPageToken'] ?? '');
    } while ($pageToken !== '');
    $kept = [];
    foreach ($existing as $event) {
        $fingerprint = $event['extendedProperties']['private']['somoySchedule'] ?? null;
        if ($fingerprint && (!isset($desired[$fingerprint]) || isset($kept[$fingerprint]))) {
            try {
                calendar_json("$url/" . rawurlencode($event['id']), 'DELETE', $token);
            } catch (CalendarError $error) {
                if (!in_array($error->status, [404, 410], true)) {
                    throw $error;
                }
            }
        } elseif ($fingerprint) {
            $kept[$fingerprint] = true;
        }
    }
    foreach ($desired as $fingerprint => $event) {
        if (!isset($kept[$fingerprint])) {
            calendar_json($url, 'POST', $token, $event);
        }
    }
}

function calendar_binding_scope(array $profile): array
{
    return ['_id' => $profile['_id'], 'user_id' => $profile['user_id']];
}

function acquire_calendar(array $profile): ?array
{
    $now = new DateTimeImmutable('now', utc());
    return c('calendar_connections')->findOneAndUpdate(
        calendar_binding_scope($profile) + ['calendar_id' => ['$exists' => true],
            '$or' => [['lease_until' => ['$exists' => false]], ['lease_until' => ['$lte' => utc_ms($now)]]]],
        ['$set' => ['lease_until' => utc_ms($now->modify('+10 minutes')), 'lease_id' => token_urlsafe(24)]],
        true,
    );
}

function refresh_calendar_token(array $config, array $binding): string
{
    $result = exchange_token($config, ['grant_type' => 'refresh_token', 'refresh_token' => open_token($config, $binding)]);
    if (!t($result['access_token'] ?? null)) {
        throw new CalendarError();
    }
    return $result['access_token'];
}

function run_calendar_sync(array $profile): bool
{
    $config = calendar_config();
    if (!$config) {
        return false;
    }
    $binding = acquire_calendar($profile);
    if (!$binding) {
        return false;
    }
    $connections = c('calendar_connections');
    $lease = calendar_binding_scope($profile) + ['lease_id' => $binding['lease_id']];
    try {
        $current = c('profiles')->findOne(owned_active_filter($profile));
        $events = [];
        // Turning reminders off empties the calendar but keeps it connected, so turning them back on restores it.
        if ($current !== null && ($current['routine']['reminders'] ?? true)) {
            [, $verified, $plans] = medicine_data($current);
            $events = calendar_events($verified, $plans, clock_now());
        }
        sync_events($binding['calendar_id'], refresh_calendar_token($config, $binding), $events);
        $connections->updateOne($lease + ['revision' => $binding['revision']],
            ['$set' => ['pending_sync' => false], '$unset' => ['sync_error' => '']]);
        return true;
    } catch (CalendarError) {
        $connections->updateOne($lease, ['$set' => ['sync_error' => true, 'pending_sync' => true]]);
        return false;
    } finally {
        $connections->updateOne($lease, ['$unset' => ['lease_until' => '', 'lease_id' => '']]);
    }
}

function queue_calendar_sync(array $profile, bool $background = true): void
{
    if (!calendar_config()) {
        return;
    }
    $result = c('calendar_connections')->updateOne(
        calendar_binding_scope($profile) + ['calendar_id' => ['$exists' => true]],
        ['$set' => ['pending_sync' => true], '$inc' => ['revision' => 1]],
    );
    if ($background && $result['matched']) {
        defer(fn() => run_calendar_sync($profile));
    }
}

// ---------------------------------------------------------------------------------------------
// Web Push (RFC 8291 aes128gcm payloads, RFC 8292 VAPID)
// ---------------------------------------------------------------------------------------------

const P256_SPKI_PREFIX = '3059301306072a8648ce3d020106082a8648ce3d030107034200';

function push_public_key(): string
{
    foreach (['SOMOY_PUSH_PRIVATE_KEY', 'SOMOY_PUSH_SUBJECT', 'SOMOY_REMINDER_SECRET'] as $name) {
        if (env($name) === '') {
            return '';
        }
    }
    return env('SOMOY_PUSH_PUBLIC_KEY');
}

function p256_public_pem(string $point): string
{
    return "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode(hex2bin(P256_SPKI_PREFIX) . $point), 64, "\n")
        . "-----END PUBLIC KEY-----\n";
}

function der_length(int $length): string
{
    return $length < 128 ? chr($length) : chr(0x81) . chr($length);
}

/** The VAPID private key from a PEM, a base64url raw 32-byte scalar, or base64 DER (as pywebpush accepts). */
function vapid_private_key(): \OpenSSLAsymmetricKey
{
    static $key;
    if ($key) {
        return $key;
    }
    $value = trim(str_replace('\n', "\n", env('SOMOY_PUSH_PRIVATE_KEY')));
    if (str_contains($value, '-----BEGIN')) {
        $key = openssl_pkey_get_private($value);
    } else {
        $raw = b64url_decode(rtrim(strtr($value, '+/', '-_'), '='));
        if ($raw !== false && strlen($raw) === 32) {
            $der = "\x02\x01\x01\x04\x20" . $raw . "\xa0\x0a\x06\x08" . hex2bin('2a8648ce3d030107');
            $raw = "\x30" . der_length(strlen($der)) . $der;
            $key = openssl_pkey_get_private("-----BEGIN EC PRIVATE KEY-----\n" . chunk_split(base64_encode($raw), 64, "\n")
                . "-----END EC PRIVATE KEY-----\n");
        } elseif ($raw !== false) {
            foreach (['PRIVATE KEY', 'EC PRIVATE KEY'] as $label) {
                $key = openssl_pkey_get_private("-----BEGIN $label-----\n" . chunk_split(base64_encode($raw), 64, "\n")
                    . "-----END $label-----\n");
                if ($key) {
                    break;
                }
            }
        }
    }
    if (!$key) {
        throw new \RuntimeException('SOMOY_PUSH_PRIVATE_KEY is not a usable P-256 key');
    }
    return $key;
}

/** A fresh P-256 key. Windows PHP builds often ship without a readable openssl.cnf, which key generation needs. */
function p256_keypair(): \OpenSSLAsymmetricKey
{
    $options = ['private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1'];
    $key = openssl_pkey_new($options);
    if (!$key) {
        $config = sys_get_temp_dir() . '/somoy-openssl.cnf';
        if (!is_file($config)) {
            file_put_contents($config, "[req]\ndistinguished_name = dn\n[dn]\n");
        }
        $key = openssl_pkey_new($options + ['config' => $config]);
    }
    while (openssl_error_string() !== false) {
        // Clear the queue so later OpenSSL calls report their own errors.
    }
    if (!$key) {
        throw new \RuntimeException('Could not create a P-256 key');
    }
    return $key;
}

function ec_point(\OpenSSLAsymmetricKey $key): string
{
    $details = openssl_pkey_get_details($key);
    return "\x04" . str_pad($details['ec']['x'], 32, "\0", STR_PAD_LEFT) . str_pad($details['ec']['y'], 32, "\0", STR_PAD_LEFT);
}

/** An ES256 signature as raw r||s rather than DER. */
function es256(string $data, \OpenSSLAsymmetricKey $key): string
{
    openssl_sign($data, $der, $key, OPENSSL_ALGO_SHA256);
    $offset = 3 + (ord($der[1]) & 0x80 ? 1 : 0);
    $rLength = ord($der[$offset]);
    $r = substr($der, $offset + 1, $rLength);
    $offset += 1 + $rLength + 1;
    $s = substr($der, $offset + 1, ord($der[$offset]));
    $pad = fn($n) => str_pad(ltrim($n, "\0"), 32, "\0", STR_PAD_LEFT);
    return $pad($r) . $pad($s);
}

function vapid_header(string $endpoint): string
{
    $parts = parse_url($endpoint);
    $claims = ['aud' => $parts['scheme'] . '://' . $parts['host'], 'exp' => time() + 12 * 3600, 'sub' => env('SOMOY_PUSH_SUBJECT')];
    $key = vapid_private_key();
    $signing = b64url(json_encode(['typ' => 'JWT', 'alg' => 'ES256'])) . '.' . b64url(json_encode($claims, JSON_UNESCAPED_SLASHES));
    $jwt = $signing . '.' . b64url(es256($signing, $key));
    return 'vapid t=' . $jwt . ', k=' . b64url(ec_point($key));
}

/** The encrypted aes128gcm body for one subscription. */
function push_body(array $subscription, string $payload): string
{
    $userPublic = b64url_decode(rtrim($subscription['keys']['p256dh'], '='));
    $authSecret = b64url_decode(rtrim($subscription['keys']['auth'], '='));
    $userKey = openssl_pkey_get_public(p256_public_pem((string)$userPublic));
    if (!$userKey || $authSecret === false) {
        throw new \ValueError('Invalid subscription keys');
    }
    $local = p256_keypair();
    $localPublic = ec_point($local);
    $shared = openssl_pkey_derive($userKey, $local);
    if ($shared === false) {
        throw new \ValueError('Key agreement failed');
    }
    $ikm = hash_hkdf('sha256', $shared, 32, "WebPush: info\0" . $userPublic . $localPublic, $authSecret);
    $salt = random_bytes(16);
    $cek = hash_hkdf('sha256', $ikm, 16, "Content-Encoding: aes128gcm\0", $salt);
    $nonce = hash_hkdf('sha256', $ikm, 12, "Content-Encoding: nonce\0", $salt);
    $cipher = openssl_encrypt($payload . "\x02", 'aes-128-gcm', $cek, OPENSSL_RAW_DATA, $nonce, $tag, '', 16);
    return $salt . pack('N', 4096) . chr(strlen($localPublic)) . $localPublic . $cipher . $tag;
}

function upcoming_events(array $plan, DateTimeImmutable $now): array
{
    $events = [];
    $day = today($now);
    $meals = ['morning' => 'breakfast', 'noon' => 'lunch', 'evening' => 'snack', 'night' => 'dinner'];
    foreach (slots($plan, $day, $now) as $dose) {
        $at = at_dhaka($day, $dose['at']);
        $snooze = $dose['snoozed_until'] ?? null;
        if ($dose['status'] === 'due') {
            $sendAt = $snooze ? parse_iso($snooze) : $at;
            $since = $now->getTimestamp() - $sendAt->getTimestamp();
            if ($since >= 0 && $since < 300) {
                $events[] = ['dose', $dose, $snooze ? iso($sendAt) : iso($sendAt)];
            }
        }
        $meal = $meals[$dose['period'] ?? ''] ?? null;
        if ($meal && t($plan['meal_basis'] ?? null) && $dose['status'] === 'upcoming') {
            $mealAt = $at->modify(-((int)$plan['meal_basis']['offset']) . ' minutes');
            $until = $mealAt->getTimestamp() - $now->getTimestamp();
            if ($until > 600 && $until <= 900) {
                $events[] = ['meal', $dose, iso($mealAt)];
            }
        }
    }
    $previous = add_days($day, -1);
    if (t($plan['snooze'][$previous] ?? null)) {
        foreach (slots($plan, $previous, $now) as $dose) {
            $snooze = $dose['snoozed_until'] ?? null;
            if ($snooze) {
                $since = $now->getTimestamp() - parse_iso($snooze)->getTimestamp();
                if ($since >= 0 && $since < 300) {
                    $events[] = ['dose', $dose + ['on' => $previous], $snooze];
                }
            }
        }
    }
    return $events;
}

/** One notification for every medicine of a profile due at the same moment. */
function group_payload(array $profile, string $kind, string $at, string $marker, array $items, DateTimeImmutable $now, string $sessionId): array
{
    $date = $items[0][2]['on'] ?? today($now);
    $labels = [];
    $periods = [];
    $reports = [];
    foreach ($items as [$plan, $medicine, $dose]) {
        $quantity = t($medicine['dosage'] ?? null) ? $medicine['dosage'] : ($dose['quantity'] ?? null);
        $labels[] = t($quantity) ? "{$medicine['label']} ($quantity)" : $medicine['label'];
        $periods[$dose['period'] ?? ''] = $dose['period'] ?? null;
        $reports[$plan['report_id'] === null ? '' : (string)$plan['report_id']] = $plan['report_id'] === null ? null : (string)$plan['report_id'];
    }
    $text = slot_reminder_text($labels, count($periods) === 1 ? reset($periods) : null);
    if ($kind === 'meal') {
        // Sent before the meal for doses that are due later, so it must not say "take now".
        $names = implode(', ', $labels);
        $text = array_merge($text, ['bn' => "$at-এ খেতে হবে: $names", 'en' => "Take at $at: $names"]);
    }
    $payload = ['tag' => "$kind:{$profile['_id']}:$date:$at:$marker",
        'title' => $kind === 'meal' ? 'খাবারের সময় · Upcoming meal' : $text['title'],
        'body' => "{$profile['name']}: {$text['bn']}\n{$text['en']}",
        'profile_id' => (string)$profile['_id'],
        'report_id' => count($reports) === 1 ? reset($reports) : null];
    if ($kind === 'dose') {
        $planIds = array_map(fn($item) => (string)$item[0]['_id'], $items);
        $payload['action_token'] = jwt_encode(['aud' => 'somoy-dose-action', 'sub' => $profile['user_id'], 'sid' => $sessionId,
            'profile' => (string)$profile['_id'], 'plan' => $planIds[0], 'plans' => $planIds, 'day' => $date, 'at' => $at,
            'event' => $marker, 'exp' => $now->getTimestamp() + 7200], Db::secret());
    }
    return $payload;
}

/**
 * Sends every [subscription, payload] job, at most 8 at a time, once each: a receipt per device and
 * notification keeps overlapping dispatcher runs from sending twice. Returns how many were sent.
 */
function deliver_notifications(array $jobs, DateTimeImmutable $now): int
{
    $current = $now->setTimezone(utc());
    $pending = [];
    foreach ($jobs as [$subscription, $payload]) {
        $dispatchId = hash('sha256', "{$subscription['_id']}:{$payload['tag']}");
        $lease = utc_ms($current->modify('+45 seconds'));
        try {
            c('push_receipts')->insertOne(['_id' => $dispatchId, 'expires_at' => utc_ms($current->modify('+2 days')),
                'leased_until' => $lease, 'sent' => false]);
        } catch (DuplicateKey) {
            $claimed = c('push_receipts')->updateOne(['_id' => $dispatchId, 'sent' => false, 'leased_until' => ['$lte' => utc_ms($current)]],
                ['$set' => ['leased_until' => $lease]]);
            if (!$claimed['modified']) {
                continue;
            }
        }
        $claim = ['_id' => $dispatchId, 'leased_until' => $lease];
        $destination = validated($subscription['subscription'] ?? null, PushSubscription());
        try {
            if (!$destination) {
                throw new \ValueError('Invalid subscription');
            }
            $body = push_body($destination, json_out($payload));
            $handle = curl_init($destination['endpoint']);
            curl_setopt_array($handle, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_RETURNTRANSFER => true,
                CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROXY => '', CURLOPT_NOPROXY => '*', CURLOPT_TIMEOUT => 4,
                CURLOPT_HTTPHEADER => ['Content-Encoding: aes128gcm', 'Content-Type: application/octet-stream', 'TTL: 300',
                    'Authorization: ' . vapid_header($destination['endpoint'])]]);
            $pending[] = [$handle, $subscription, $claim];
        } catch (\ValueError|\RuntimeException) {
            c('push_receipts')->deleteOne($claim);
        }
    }
    $sent = 0;
    foreach (array_chunk($pending, 8) as $batch) {
        $multi = curl_multi_init();
        foreach ($batch as [$handle]) {
            curl_multi_add_handle($multi, $handle);
        }
        do {
            $status = curl_multi_exec($multi, $running);
            if ($running) {
                curl_multi_select($multi, 1.0);
            }
        } while ($running && $status === CURLM_OK);
        foreach ($batch as [$handle, $subscription, $claim]) {
            $code = (int)curl_getinfo($handle, CURLINFO_RESPONSE_CODE);
            curl_multi_remove_handle($multi, $handle);
            if ($code >= 200 && $code < 300) {
                c('push_receipts')->updateOne($claim, ['$set' => ['sent' => true]]);
                $sent++;
                continue;
            }
            if (in_array($code, [404, 410], true)) {
                c('push_subscriptions')->deleteOne(['_id' => $subscription['_id']]);
            }
            c('push_receipts')->deleteOne($claim);
        }
        curl_multi_close($multi);
    }
    return $sent;
}
