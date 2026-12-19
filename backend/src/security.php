<?php
declare(strict_types=1);

namespace Somoy;

use MongoDB\BSON\ObjectId;

// Fixed lifetime. Logout revokes this device without affecting other devices.
const SESSION_LIFETIME = 7 * 86400;
const SESSION_COOKIE = '__Host-shomoy';

final class InvalidToken extends \Exception
{
}

/** HS256 JWT, compatible with the tokens PyJWT issued before the move to PHP. */
function jwt_encode(array $claims, string $secret): string
{
    $header = b64url(json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
    $payload = b64url(json_encode($claims, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
    return "$header.$payload." . b64url(hash_hmac('sha256', "$header.$payload", $secret, true));
}

function jwt_decode(string $token, string $secret, array $require, ?string $audience = null, int $leeway = 0): array
{
    $parts = explode('.', $token);
    if (count($parts) !== 3) {
        throw new InvalidToken('Not enough segments');
    }
    [$header64, $payload64, $signature64] = $parts;
    $header = json_decode((string)b64url_decode($header64), true);
    $payload = json_decode((string)b64url_decode($payload64), true);
    $signature = b64url_decode($signature64);
    if (!is_array($header) || ($header['alg'] ?? null) !== 'HS256' || !is_array($payload) || $signature === false) {
        throw new InvalidToken('Invalid token');
    }
    if (!hash_equals(hash_hmac('sha256', "$header64.$payload64", $secret, true), $signature)) {
        throw new InvalidToken('Signature verification failed');
    }
    foreach ($require as $claim) {
        if (!array_key_exists($claim, $payload)) {
            throw new InvalidToken("Missing $claim");
        }
    }
    $now = time();
    foreach (['exp', 'iat', 'nbf'] as $claim) {
        if (array_key_exists($claim, $payload) && !is_int($payload[$claim]) && !is_float($payload[$claim])) {
            throw new InvalidToken("Invalid $claim");
        }
    }
    if (isset($payload['exp']) && $payload['exp'] <= $now - $leeway) {
        throw new InvalidToken('Signature has expired');
    }
    if (isset($payload['iat']) && $payload['iat'] > $now + $leeway) {
        throw new InvalidToken('The token is not yet valid (iat)');
    }
    if (isset($payload['nbf']) && $payload['nbf'] > $now + $leeway) {
        throw new InvalidToken('The token is not yet valid (nbf)');
    }
    if (array_key_exists('sub', $payload) && !is_string($payload['sub'])) {
        throw new InvalidToken('Subject must be a string');
    }
    $tokenAudience = $payload['aud'] ?? null;
    if ($audience === null && $tokenAudience !== null) {
        throw new InvalidToken('Invalid audience');
    }
    if ($audience !== null) {
        $audiences = is_array($tokenAudience) ? $tokenAudience : [$tokenAudience];
        if (!in_array($audience, $audiences, true)) {
            throw new InvalidToken('Invalid audience');
        }
    }
    return $payload;
}

function session(array $user, Request $request): array
{
    // The personal profile is created once per sign-in, not on every profile list.
    if (t($user['preferences'] ?? null)) {
        ensure_personal_profile($user, validated($user['preferences'], AccountPreferences()) ?? default_preferences());
    }
    $uid = (string)$user['_id'];
    $token = bin2hex(random_bytes(32));
    $secret = '';
    $expiry = clock_now()->modify('+' . SESSION_LIFETIME . ' seconds');
    if ($request->header('authorization') === 'Session cookie') {
        $token = 'web.' . $token;
        $secret = bin2hex(random_bytes(32));
        session_cookie($secret);
    }
    c('sessions')->insertOne([
        '_id' => hash('sha256', $token . $secret), 'user_id' => $uid,
        'expires_at' => utc_ms($expiry),
    ]);
    return ['access_token' => $token, 'expires_at' => iso($expiry), 'user' => ['id' => $uid, 'name' => $user['name']]];
}

function bearer(Request $request): string
{
    $header = $request->header('authorization') ?? '';
    if (!preg_match('~^Bearer\s+(\S+)\s*$~i', $header, $m)) {
        throw new HttpError(401, 'Not authenticated', ['WWW-Authenticate' => 'Bearer']);
    }
    return $m[1];
}

function session_cookie(string $secret): void
{
    setcookie(SESSION_COOKIE, $secret, [
        'expires' => $secret === '' ? 1 : time() + SESSION_LIFETIME,
        'path' => '/', 'secure' => true, 'httponly' => true, 'samesite' => 'Strict',
    ]);
}

// A web session requires both the HttpOnly cookie and the matching authorization header.
function session_digest(Request $request): string
{
    $token = bearer($request);
    $secret = '';
    if (preg_match('/^web\.[a-f0-9]{64}$/D', $token)) {
        $secret = $_COOKIE[SESSION_COOKIE] ?? '';
        if (!is_string($secret) || !preg_match('/^[a-f0-9]{64}$/D', $secret)) {
            fail(401, 'Please sign in again.');
        }
    } elseif (!preg_match('/^[a-f0-9]{64}$/D', $token)) {
        fail(401, 'Please sign in again.');
    }
    return hash('sha256', $token . $secret);
}

function owner(Request $request): string
{
    $session = c('sessions')->findOne(['_id' => session_digest($request), 'expires_at' => ['$gt' => utc_ms()]]);
    if (!$session) {
        fail(401, 'Please sign in again.');
    }
    return $session['user_id'];
}

// ---------------------------------------------------------------------------------------------
// Profiles: access and fields
// ---------------------------------------------------------------------------------------------

const ACTIVE_PROFILE = ['archived_at' => ['$exists' => false]];
const PROFILE_FIELDS = ['name' => 1, 'user_id' => 1, 'relationship' => 1, 'date_of_birth' => 1, 'gender' => 1,
    'routine' => 1, 'is_self' => 1, 'simple_mode' => 1, 'caregiver_phone' => 1];

function find_profile(string $profileId, array $scope): array
{
    $profile = null;
    if (valid_oid($profileId)) {
        $profile = c('profiles')->findOne(['_id' => new ObjectId($profileId)] + $scope);
    }
    if ($profile === null) {
        fail(404, 'Family member not found.');
    }
    return $profile;
}

function owned_profile_for(string $profileId, string $uid): array
{
    return find_profile($profileId, ACTIVE_PROFILE + ['user_id' => $uid]);
}

function owned_profile(Request $request): array
{
    return owned_profile_for($request->param('profile_id'), owner($request));
}

function visible_profile(Request $request): array
{
    $uid = owner($request);
    $profile = find_profile($request->param('profile_id'),
        ACTIVE_PROFILE + ['$or' => [['user_id' => $uid], ['viewers' => $uid]]]);
    $profile['access'] = $profile['user_id'] === $uid ? 'owner' : 'viewer';
    return $profile;
}

function owned_active_filter(array $profile): array
{
    return ['_id' => $profile['_id'], 'user_id' => $profile['user_id']] + ACTIVE_PROFILE;
}

function update_member(array $scope, array $update): void
{
    if (!c('profiles')->updateOne($scope, $update)['matched']) {
        fail(404, 'Family member not found.');
    }
}

function profile_routine(array $profile): array
{
    return array_merge(default_routine(), is_array($profile['routine'] ?? null) ? $profile['routine'] : []);
}

function clean_name(string $value): string
{
    if (strip($value) === '') {
        fail(422, 'Enter a name.');
    }
    return strip($value);
}

function member_fields(array $data): array
{
    if ($data['date_of_birth'] !== null && $data['date_of_birth'] > today()) {
        fail(422, 'Choose a date of birth in the past or today.');
    }
    $fields = ['name' => clean_name($data['name']), 'relationship' => strip($data['relationship']),
        'date_of_birth' => $data['date_of_birth'], 'gender' => strip($data['gender'])];
    if ($data['simple_mode'] !== null) {
        $fields['simple_mode'] = $data['simple_mode'];
    }
    if ($data['caregiver_phone'] !== null) {
        $fields['caregiver_phone'] = $data['caregiver_phone'];
    }
    return $fields;
}

function member_view(array $profile, string $uid): array
{
    $mine = $profile['user_id'] === $uid;
    return ['id' => (string)$profile['_id'], 'name' => $profile['name'],
        'relationship' => $profile['relationship'] ?? '', 'date_of_birth' => $profile['date_of_birth'] ?? null,
        'gender' => $profile['gender'] ?? '', 'is_self' => $profile['is_self'] ?? false,
        'simple_mode' => $profile['simple_mode'] ?? false,
        'caregiver_phone' => (t($profile['simple_mode'] ?? null) || $mine) ? ($profile['caregiver_phone'] ?? '') : '',
        'access' => $mine ? 'owner' : 'viewer'];
}

function ensure_personal_profile(array $user, array $preferences): void
{
    if (in_array($preferences['care_mode'], ['self', 'both'], true)) {
        c('profiles')->updateOne(
            ['_id' => $user['_id'], 'user_id' => (string)$user['_id']],
            ['$setOnInsert' => ['name' => $user['name'], 'is_self' => true, 'relationship' => 'Self',
                'routine' => $preferences['routine']]],
            true,
        );
    }
}

// ---------------------------------------------------------------------------------------------
// Daily limit on cloud AI requests
// ---------------------------------------------------------------------------------------------

function reserve_cloud_ai_request(string $model): void
{
    $configured = trim(env('SOMOY_CLOUD_AI_DAILY_LIMIT', '0'));
    $limit = (ctype_digit($configured) ? (int)$configured : 0) ?: ((env('VERCEL_ENV') === 'production' || env('SOMOY_ENV') === 'production') ? 200 : 5);
    $day = (new \DateTimeImmutable('now', utc()))->format('Y-m-d');
    $provider = $model === GOOGLE_VISION ? 'google-vision' : $model;
    $scope = ['_id' => "$provider:$day", 'count' => ['$lt' => $limit]];
    $increment = ['$inc' => ['count' => 1]];
    try {
        $result = c('ocr_usage')->updateOne($scope, $increment, true);
    } catch (DuplicateKey) {
        // A competing request created the day, or its quota has already been used.
        $result = c('ocr_usage')->updateOne($scope, $increment);
    }
    if (!$result['matched'] && $result['upserted_id'] === null) {
        fail(429, "Today's handwriting limit has been reached. Try again tomorrow or enter the details manually.");
    }
}
