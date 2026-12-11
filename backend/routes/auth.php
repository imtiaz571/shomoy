<?php
declare(strict_types=1);

namespace Somoy;

use DateTimeImmutable;
use MongoDB\BSON\ObjectId;

function auth_routes(Router $r): void
{
    $r->get('/health', fn() => ['status' => 'ok']);

    $r->get('/api/auth/firebase-config', fn() => [
        'api_key' => firebase_api_key(),
        'auth_domain' => trim(env('SOMOY_FIREBASE_AUTH_DOMAIN', 'somoy-auth.firebaseapp.com')),
        'project_id' => trim(env('SOMOY_FIREBASE_PROJECT_ID', 'somoy-auth')),
    ]);

    // Swap a still-valid session for a fresh one, so active users are not signed out.
    $r->post('/api/auth/refresh', function (Request $req) {
        $uid = owner($req);
        if (!valid_oid($uid) || !c('users')->findOne(['_id' => new ObjectId($uid)], ['_id' => 1])) {
            fail(401, 'Please sign in again.');
        }
        return ['access_token' => access_token($uid)];
    });

    $r->post('/api/auth/firebase-session', function (Request $req) {
        $data = body($req, FirebaseSession());
        [$firebaseUid, $email, $displayName] = verified_firebase_user($data['id_token']);
        $users = c('users');
        if ($linked = $users->findOne(['firebase_uid' => $firebaseUid])) {
            return session($linked);
        }
        if ($existing = $users->findOne(['email' => $email])) {
            $passwordHash = $existing['password_hash'] ?? null;
            if (t($existing['firebase_uid'] ?? null) || !t($passwordHash)) {
                fail(409, 'This email is linked to another Firebase account.');
            }
            if (!password_verify($data['previous_password'], $passwordHash)) {
                fail(409, ['code' => 'previous_password_required',
                    'message' => 'Enter your previous SOMOY password to link your existing records.']);
            }
            try {
                $updated = $users->updateOne(['_id' => $existing['_id'], 'password_hash' => $passwordHash,
                    'firebase_uid' => ['$exists' => false]],
                    ['$set' => ['firebase_uid' => $firebaseUid], '$unset' => ['password_hash' => '']]);
            } catch (DuplicateKey) {
                fail(409, 'Account sign-in changed. Sign in again.');
            }
            if ($updated['modified'] || $users->findOne(['_id' => $existing['_id'], 'firebase_uid' => $firebaseUid])) {
                return session($existing);
            }
            fail(409, 'Account sign-in changed. Sign in again.');
        }
        $name = t($data['name']) ? $data['name'] : (t($displayName) ? $displayName : $email);
        $user = ['firebase_uid' => $firebaseUid, 'email' => $email, 'name' => clean_name($name),
            'preferences' => $data['preferences']];
        try {
            $user['_id'] = $users->insertOne($user);
        } catch (DuplicateKey) {
            if ($linked = $users->findOne(['firebase_uid' => $firebaseUid])) {
                return session($linked);
            }
            fail(409, 'Account sign-in changed. Sign in again.');
        }
        return session($user);
    });

    $r->get('/api/auth/preferences', function (Request $req) {
        $uid = owner($req);
        $user = valid_oid($uid) ? c('users')->findOne(['_id' => new ObjectId($uid)], ['preferences' => 1]) : null;
        return $user['preferences'] ?? default_preferences();
    });

    $r->put('/api/auth/preferences', function (Request $req) {
        $uid = owner($req);
        $data = body($req, AccountPreferences());
        $user = valid_oid($uid) ? c('users')->findOne(['_id' => new ObjectId($uid)], ['name' => 1]) : null;
        if (!$user) {
            fail(404, 'Account not found.');
        }
        ensure_personal_profile($user, $data);
        c('users')->updateOne(['_id' => $user['_id']], ['$set' => ['preferences' => $data]]);
        return $data;
    });

    $r->get('/api/auth/google-calendar/callback', function (Request $req) {
        $config = calendar_config();
        $state = query_str($req, 'state', '');
        $code = query_str($req, 'code', '');
        if (!$config || $state === '') {
            return Response::redirect('/medicines?calendar=failed');
        }
        $stateHash = hash('sha256', $state);
        $now = new DateTimeImmutable('now', utc());
        $binding = c('calendar_connections')->findOneAndUpdate(
            ['oauth_state' => $stateHash, 'oauth_until' => ['$gt' => utc_ms($now)], 'calendar_id' => ['$exists' => false]],
            ['$unset' => ['oauth_state' => '', 'oauth_verifier' => '', 'oauth_until' => ''],
                '$set' => ['oauth_claim' => $stateHash, 'oauth_claim_until' => utc_ms($now->modify('+10 minutes'))]],
        );
        if ($binding === null) {
            return Response::redirect('/medicines?calendar=failed');
        }
        $profile = ['_id' => $binding['_id'], 'user_id' => $binding['user_id']];
        $scope = calendar_binding_scope($profile) + ['oauth_claim' => $stateHash];
        $outcome = 'failed';
        try {
            if ($code !== '' && c('profiles')->findOne(owned_active_filter($profile), ['_id' => 1])) {
                $tokens = exchange_token($config, ['grant_type' => 'authorization_code', 'code' => $code,
                    'redirect_uri' => $config['redirect_uri'], 'code_verifier' => $binding['oauth_verifier']]);
                if (t($tokens['access_token'] ?? null) && t($tokens['refresh_token'] ?? null)
                    && in_array(CALENDAR_SCOPE, split_ws((string)($tokens['scope'] ?? '')), true)) {
                    $response = calendar_json(CALENDAR_API . '/calendars', 'POST', $tokens['access_token'],
                        ['summary' => 'SOMOY Medicines', 'timeZone' => 'Asia/Dhaka']);
                    if (t($response['id'] ?? null)) {
                        c('calendar_connections')->updateOne($scope, ['$set' => [
                            'calendar_id' => $response['id'], 'token' => seal_token($config, $profile['_id'], $tokens['refresh_token']),
                            'pending_sync' => true, 'revision' => 0,
                        ]]);
                        defer(fn() => run_calendar_sync($profile));
                        $outcome = 'connected';
                    }
                }
            }
        } catch (CalendarError) {
        } finally {
            c('calendar_connections')->updateOne($scope, ['$unset' => ['oauth_claim' => '', 'oauth_claim_until' => '']]);
        }
        return Response::redirect("/medicines?id={$profile['_id']}&calendar=$outcome");
    });

    $r->get('/api/account', function (Request $req) {
        $uid = owner($req);
        if (query_bool($req, 'include_profiles')) {
            return ['id' => $uid, 'profiles' => list_profiles($uid, false)];
        }
        return ['id' => $uid];
    });
}

function calendar_routes(Router $r): void
{
    $r->get('/api/profiles/{profile_id}/calendar', function (Request $req) {
        $profile = owned_profile($req);
        if (!calendar_config()) {
            return ['available' => false, 'connected' => false];
        }
        $binding = c('calendar_connections')->findOne(calendar_binding_scope($profile),
            ['calendar_id' => 1, 'pending_sync' => 1, 'sync_error' => 1]) ?? [];
        return ['available' => true, 'connected' => t($binding['calendar_id'] ?? null),
            'pending' => t($binding['pending_sync'] ?? null), 'error' => t($binding['sync_error'] ?? null)];
    });

    $r->post('/api/profiles/{profile_id}/calendar/connect', function (Request $req) {
        $profile = owned_profile($req);
        $config = calendar_config();
        if (!$config) {
            fail(503, 'Google Calendar is unavailable on this server.');
        }
        [$state, $verifier] = [token_urlsafe(32), token_urlsafe(48)];
        $now = new DateTimeImmutable('now', utc());
        $scope = calendar_binding_scope($profile) + ['calendar_id' => ['$exists' => false],
            '$or' => [['oauth_claim' => ['$exists' => false]], ['oauth_claim_until' => ['$lte' => utc_ms($now)]]]];
        try {
            c('calendar_connections')->updateOne($scope, ['$set' => [
                'oauth_state' => hash('sha256', $state), 'oauth_verifier' => $verifier,
                'oauth_until' => utc_ms($now->modify('+10 minutes')),
            ], '$unset' => ['oauth_claim' => '', 'oauth_claim_until' => '']], true);
        } catch (DuplicateKey) {
            fail(409, 'This member is connected or a connection is already being completed.');
        }
        $params = ['client_id' => $config['client_id'], 'redirect_uri' => $config['redirect_uri'], 'response_type' => 'code',
            'scope' => CALENDAR_SCOPE, 'access_type' => 'offline', 'prompt' => 'consent', 'state' => $state,
            'code_challenge_method' => 'S256', 'code_challenge' => b64url(hash('sha256', $verifier, true))];
        return ['url' => 'https://accounts.google.com/o/oauth2/v2/auth?' . http_build_query($params, '', '&', PHP_QUERY_RFC1738)];
    });

    $r->post('/api/profiles/{profile_id}/calendar/sync', fn(Request $req) => ['synced' => run_calendar_sync(owned_profile($req))]);

    $r->delete('/api/profiles/{profile_id}/calendar', function (Request $req) {
        $profile = owned_profile($req);
        $config = calendar_config();
        if (!$config) {
            fail(503, 'Google Calendar is unavailable on this server.');
        }
        $binding = acquire_calendar($profile);
        if (!$binding) {
            fail(409, 'Wait for the current calendar update before disconnecting.');
        }
        $scope = calendar_binding_scope($profile) + ['lease_id' => $binding['lease_id']];
        try {
            calendar_json(CALENDAR_API . '/calendars/' . rawurlencode($binding['calendar_id']), 'DELETE',
                refresh_calendar_token($config, $binding));
        } catch (CalendarError $error) {
            if (!in_array($error->status, [404, 410], true)) {
                c('calendar_connections')->updateOne($scope, ['$unset' => ['lease_until' => '', 'lease_id' => '']]);
                fail(502, 'Google could not remove this calendar. Try again later.');
            }
        }
        c('calendar_connections')->deleteOne($scope);
        return ['disconnected' => true];
    });
}
