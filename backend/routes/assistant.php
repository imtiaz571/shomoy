<?php
declare(strict_types=1);

namespace Somoy;

use MongoDB\BSON\ObjectId;

const CHAT_MESSAGES_KEPT = 200;
const CHATS_LISTED = 100;

/** Chats belong to the person asking, so a viewer of a shared profile never sees the owner's chats. */
function chat_scope(array $profile, string $uid): array
{
    return ['user_id' => $uid, 'profile_id' => $profile['_id']];
}

function find_chat(?string $chatId, array $scope): array
{
    $chat = valid_oid($chatId) ? c('assistant_chats')->findOne(['_id' => new ObjectId($chatId)] + $scope) : null;
    if ($chat === null) {
        fail(404, 'Chat not found.');
    }
    return $chat;
}

function assistant_answer(array $data, array $profile, string $question, array $context): array
{
    $topic = guidance_topic($question);
    if (in_array($topic, ['emergency', 'consultation', 'care'], true)) {
        return answer_records($question, $data['language'], []);
    }
    $records = c('reports')->find(['profile_id' => $profile['_id'], 'user_id' => $profile['user_id'],
        '$or' => [['status' => CONFIRMED], ['status' => ['$exists' => false]]]],
        ['kind' => 1, 'review' => 1, 'status' => 1], ['review.recorded_on' => -1, '_id' => -1]);
    $question = resolve_followup($question, $context, $records);
    $route = null;
    if (($data['allow_cloud'] ?? false) && $topic === null && ($profile['access'] ?? null) === 'owner' && gemini_key() !== '') {
        try {
            reserve_cloud_ai_request('google-gemini-assistant');
            $route = route_record_question($question, $data['language'], $records);
        } catch (HttpError $error) {
            if ($error->status !== 429) {
                throw $error;
            }
        }
    }
    $reply = answer_records($question, $data['language'], $records, $route);
    return $route ? $reply + ['provider' => 'Google Gemini'] : $reply;
}

function assistant_routes(Router $r): void
{
    $r->post('/api/profiles/{profile_id}/assistant', function (Request $req) {
        $profile = visible_profile($req);
        $uid = owner($req);
        $data = body($req, AssistantQuestion());
        $scope = chat_scope($profile, $uid);
        $chat = t($data['chat_id']) ? find_chat($data['chat_id'], $scope) : null;
        if ($chat) {
            $asked = array_values(array_filter($chat['messages'], fn($m) => ($m['role'] ?? null) === 'user'));
            $context = array_map(fn($m) => $m['text'], array_slice($asked, -4));
        } else {
            $context = $data['context'];
        }
        $reply = assistant_answer($data, $profile, $data['question'], $context);

        $now = iso(new \DateTimeImmutable('now', utc()));
        $turn = [
            ['role' => 'user', 'text' => $data['question'], 'at' => $now],
            ['role' => 'assistant', 'reply' => $reply, 'language' => $data['language'], 'at' => $now],
        ];
        if ($chat) {
            c('assistant_chats')->updateOne(['_id' => $chat['_id']] + $scope, [
                '$push' => ['messages' => ['$each' => $turn, '$slice' => -CHAT_MESSAGES_KEPT]],
                '$set' => ['updated_at' => $now],
            ]);
            [$chatId, $title] = [$chat['_id'], $chat['title']];
        } else {
            $title = mb_substr(squash($data['question']), 0, 80);
            $chatId = c('assistant_chats')->insertOne($scope + ['title' => $title, 'created_at' => $now, 'updated_at' => $now,
                'messages' => $turn]);
        }
        return $reply + ['chat' => ['id' => (string)$chatId, 'title' => $title, 'updated_at' => $now]];
    });

    $r->get('/api/profiles/{profile_id}/assistant/chats', function (Request $req) {
        $profile = visible_profile($req);
        $chats = c('assistant_chats')->find(chat_scope($profile, owner($req)), ['title' => 1, 'updated_at' => 1],
            ['updated_at' => -1], CHATS_LISTED);
        return ['chats' => array_map(fn($chat) => ['id' => (string)$chat['_id'], 'title' => $chat['title'],
            'updated_at' => $chat['updated_at']], $chats)];
    });

    $r->get('/api/profiles/{profile_id}/assistant/chats/{chat_id}', function (Request $req) {
        $profile = visible_profile($req);
        $chat = find_chat($req->param('chat_id'), chat_scope($profile, owner($req)));
        return ['id' => (string)$chat['_id'], 'title' => $chat['title'], 'updated_at' => $chat['updated_at'],
            'messages' => $chat['messages']];
    });

    $r->delete('/api/profiles/{profile_id}/assistant/chats/{chat_id}', function (Request $req) {
        $profile = visible_profile($req);
        $scope = chat_scope($profile, owner($req));
        $chat = find_chat($req->param('chat_id'), $scope);
        c('assistant_chats')->deleteOne(['_id' => $chat['_id']] + $scope);
        return ['deleted' => true];
    });
}

function reminder_routes(Router $r): void
{
    $r->get('/api/profiles/{profile_id}/push', function (Request $req) {
        $sub = c('push_subscriptions')->findOne(['profile_id' => owned_profile($req)['_id'], 'session_id' => session_digest($req)]);
        return ['public_key' => push_public_key(), 'endpoint' => $sub['subscription']['endpoint'] ?? null];
    });

    $r->put('/api/profiles/{profile_id}/push', function (Request $req) {
        $profile = owned_profile($req);
        $data = body($req, PushSubscription());
        if (push_public_key() === '') {
            fail(503, 'Background reminders are unavailable on this server.');
        }
        $scope = ['profile_id' => $profile['_id'], 'user_id' => $profile['user_id'], 'subscription.endpoint' => $data['endpoint']];
        try {
            c('push_subscriptions')->updateOne($scope, ['$set' => ['subscription' => $data, 'session_id' => session_digest($req)]], true);
        } catch (DuplicateKey) {
            c('push_subscriptions')->updateOne($scope, ['$set' => ['subscription' => $data, 'session_id' => session_digest($req)]]);
        }
        update_member(owned_active_filter($profile), ['$set' => ['routine.reminders' => true]]);
        return ['subscribed' => true];
    });

    $r->get('/api/reminders/dispatch', function (Request $req) {
        $token = bearer($req);
        $secret = env('SOMOY_REMINDER_SECRET');
        $pushReady = push_public_key() !== '';
        $calendarReady = calendar_config() !== null;
        if ($secret === '' || !($pushReady || $calendarReady) || !hash_equals($secret, $token)) {
            fail(401, 'Reminder dispatch is unavailable.');
        }
        $now = clock_now();
        $jobs = [];
        foreach ($pushReady ? c('profiles')->find(ACTIVE_PROFILE + ['routine.reminders' => true]) : [] as $profile) {
            $subscriptions = c('push_subscriptions')->find(['profile_id' => $profile['_id'], 'user_id' => $profile['user_id']]);
            // Legacy or expired sessions cannot receive new health notifications.
            $subscriptions = array_filter($subscriptions, static fn($device) =>
                isset($device['session_id']) && c('sessions')->findOne([
                    '_id' => $device['session_id'], 'expires_at' => ['$gt' => utc_ms()],
                ]) !== null);
            if (!$subscriptions) {
                continue;
            }
            [, $verified, $plans] = medicine_data($profile);
            $groups = [];
            foreach ($plans as $plan) {
                $medicine = $verified[plan_key($plan['report_id'], $plan['line_index'], $plan['source_version'])];
                foreach (upcoming_events($plan, $now) as [$kind, $dose, $marker]) {
                    $day = $dose['on'] ?? today($now);
                    $groups["$kind\0$day\0{$dose['at']}\0$marker"][] = [$plan, $medicine, $dose];
                }
            }
            foreach ($groups as $key => $items) {
                [$kind, , $at, $marker] = explode("\0", (string)$key);
                foreach ($subscriptions as $device) {
                    $jobs[] = [$device, group_payload($profile, $kind, $at, $marker, $items, $now, $device['session_id'])];
                }
            }
        }
        $sent = deliver_notifications($jobs, $now);
        $synced = 0;
        if ($calendarReady) {
            foreach (c('calendar_connections')->find(['pending_sync' => true, 'calendar_id' => ['$exists' => true]], ['user_id' => 1], null, 4) as $binding) {
                $synced += run_calendar_sync($binding) ? 1 : 0;
            }
        }
        return ['sent' => $sent, 'calendars_synced' => $synced];
    });

    $r->post('/api/reminders/dose-action', function (Request $req) {
        $data = body($req, PushDoseAction());
        try {
            $decoded = jwt_decode($data['token'], Db::secret(), ['exp', 'sub'], 'somoy-dose-action');
            if (!is_string($decoded['sid'] ?? null) || !c('sessions')->findOne([
                '_id' => $decoded['sid'], 'user_id' => $decoded['sub'], 'expires_at' => ['$gt' => utc_ms()],
            ])) {
                throw new InvalidToken('Session ended');
            }
            $dose = validated(['on' => $decoded['day'] ?? null, 'at' => $decoded['at'] ?? null,
                'status' => $data['action'] === 'snooze' ? 'taken' : $data['action']], DoseLog());
            if (!$dose || !is_string($decoded['profile'] ?? null) || !is_string($decoded['event'] ?? null)) {
                throw new InvalidToken('Invalid claims');
            }
            $profile = owned_profile_for($decoded['profile'], $decoded['sub']);
            $planIds = array_map('strval', t($decoded['plans'] ?? null) ? $decoded['plans'] : [$decoded['plan'] ?? '']);
            $event = $decoded['event'];
        } catch (InvalidToken|HttpError) {
            fail(401, 'Open SHOMOY to log this dose.');
        }
        $now = clock_now();
        $today = today($now);
        $crossesMidnight = $dose['on'] === add_days($today, -1) && str_starts_with($event, $today);
        if (!t($profile['routine']['reminders'] ?? null) || ($dose['on'] !== $today && !$crossesMidnight)) {
            fail(409, 'Open SHOMOY to log this dose.');
        }
        $day = $dose['on'];
        $handled = 0;
        foreach ($planIds as $planId) {
            try {
                [$query, $plan] = owned_medicine_plan($planId, $profile);
            } catch (HttpError) {
                continue;
            }
            $due = array_filter(slots($plan, $day, $now), fn($slot) => $slot['at'] === $dose['at'] && $slot['status'] === 'due');
            if (!$due) {
                continue;
            }
            if ($data['action'] === 'snooze') {
                $stored = $plan['snooze'][$day][$dose['at']] ?? null;
                if (t($stored) && $stored !== $event) {
                    $handled++;
                    continue;
                }
                $update = [["snooze.$day.{$dose['at']}" => iso($now->modify('+10 minutes'))], 'snoozed'];
            } else {
                $update = [["dose_log.$day.{$dose['at']}" => $dose['status']], 'dose_logged'];
            }
            try {
                update_plan($query, ...$update);
            } catch (HttpError) {
                // This plan changed meanwhile; still record the other medicines in the reminder.
                continue;
            }
            $handled++;
        }
        if (!$handled) {
            fail(409, 'This dose has already been logged or is no longer scheduled.');
        }
        return ['saved' => true, 'count' => $handled];
    });
}
