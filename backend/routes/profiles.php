<?php
declare(strict_types=1);

namespace Somoy;

use MongoDB\BSON\ObjectId;

function list_profiles(string $uid, bool $archived): array
{
    $scope = $archived ? ['user_id' => $uid, 'archived_at' => ['$exists' => true]]
        : ACTIVE_PROFILE + ['$or' => [['user_id' => $uid], ['viewers' => $uid]]];
    return array_map(fn($profile) => member_view($profile, $uid), c('profiles')->find($scope, PROFILE_FIELDS));
}

function profile_details(array $profile, ?string $recordId = null, bool $includeResults = true): array
{
    $scope = ['profile_id' => $profile['_id'], 'user_id' => $profile['user_id']];
    if ($recordId !== null) {
        $scope['_id'] = oid_or_null($recordId);
    }
    $records = c('reports')->find($scope, ['filename' => 1, 'kind' => 1, 'review' => 1, 'status' => 1, 'content_type' => 1,
        'category' => 1, 'thumbnail_size' => 1, 'has_thumbnail' => ['$ne' => [['$type' => '$thumbnail'], 'missing']]], ['_id' => -1]);
    $viewer = ($profile['access'] ?? null) === 'viewer';
    $reports = [];
    foreach ($records as $record) {
        $status = review_status($record);
        if ($viewer && $status !== CONFIRMED) {
            continue;
        }
        $kind = $record['kind'] ?? 'report';
        $review = $status === CONFIRMED ? ($record['review'] ?? null) : null;
        if ($review && !$includeResults) {
            $review = array_intersect_key($review, ['recorded_on' => 1, 'doctor' => 1]);
        } elseif ($review && $kind === 'report') {
            $review['lines'] = array_map(fn($line) => array_merge($line,
                ['range_status' => printed_range_status((string)($line['value'] ?? ''), (string)($line['detail'] ?? ''))]), $review['lines']);
        }
        $handwriting = ($recordId !== null && ($profile['access'] ?? null) === 'owner' && $status !== CONFIRMED) ? handwriting_model() : null;
        if (!can_read_document($kind, $record['content_type'] ?? null, $handwriting)) {
            $handwriting = null;
        }
        $hasThumbnail = t($record['has_thumbnail'] ?? null);
        $reports[] = [
            'id' => (string)$record['_id'], 'filename' => $record['filename'],
            'kind' => $kind, 'status' => $status, 'review' => $review,
            'category' => $record['category'] ?? null,
            'uploaded_on' => (new \DateTimeImmutable('@' . $record['_id']->getTimestamp()))->setTimezone(dhaka())->format('Y-m-d'),
            'content_type' => $record['content_type'] ?? null,
            'has_thumbnail' => $hasThumbnail,
            'thumbnail_size' => $hasThumbnail ? ($record['thumbnail_size'] ?? null) : null,
            'handwriting_available' => t($handwriting),
            'handwriting_provider' => $handwriting ? (CLOUD_HANDWRITING_PROVIDERS[$handwriting] ?? null) : null,
        ];
    }
    $data = member_view($profile, $profile['user_id']);
    if ($viewer && !$data['simple_mode']) {
        $data['caregiver_phone'] = '';
    }
    return $data + ['access' => $profile['access'] ?? 'owner', 'reports' => $reports];
}

function profile_routes(Router $r): void
{
    $r->get('/api/profiles', fn(Request $req) => list_profiles(owner($req), query_bool($req, 'archived')));

    $r->post('/api/profiles', function (Request $req) {
        $uid = owner($req);
        $profile = ['user_id' => $uid] + member_fields(body($req, Member()));
        $profile['_id'] = c('profiles')->insertOne($profile);
        return member_view($profile, $uid);
    }, 201);

    $r->put('/api/profiles/{profile_id}/routine', function (Request $req) {
        $profile = owned_profile($req);
        $routine = body($req, DailyRoutine());
        $tomorrow = add_days(today(), 1);
        $active = c('medicine_plans')->find(['profile_id' => $profile['_id'], 'user_id' => $profile['user_id'], 'enabled' => true,
            'ends_on' => ['$gte' => $tomorrow], 'meal_basis' => ['$exists' => true]], ['meal_basis' => 1]);
        foreach ($active as $plan) {
            if (!meal_doses($plan['meal_basis'], $routine)) {
                fail(422, 'These meal times would overlap doses or move one to another day. Check the routine or edit the affected schedule.');
            }
        }
        update_member(owned_active_filter($profile), ['$set' => ['routine' => $routine, "routine_history.$tomorrow" => $routine]]);
        queue_calendar_sync($profile);
        return $routine;
    });

    $r->put('/api/profiles/{profile_id}', function (Request $req) {
        $profile = owned_profile($req);
        $fields = member_fields(body($req, Member()));
        update_member(owned_active_filter($profile), ['$set' => $fields]);
        return member_view(array_merge($profile, $fields), $profile['user_id']);
    });

    $r->delete('/api/profiles/{profile_id}', function (Request $req) {
        $profile = owned_profile($req);
        update_member(owned_active_filter($profile), ['$set' => ['archived_at' => iso(clock_now()), 'viewers' => []]]);
        queue_calendar_sync($profile);
        return ['removed' => true];
    });

    $r->post('/api/profiles/{profile_id}/restore', function (Request $req) {
        $uid = owner($req);
        $profile = find_profile($req->param('profile_id'), ['user_id' => $uid, 'archived_at' => ['$exists' => true]]);
        update_member(['_id' => $profile['_id'], 'user_id' => $uid, 'archived_at' => ['$exists' => true]],
            ['$unset' => ['archived_at' => ''], '$set' => ['viewers' => []]]);
        return ['restored' => true];
    });

    $r->get('/api/profiles/{profile_id}/viewers', function (Request $req) {
        $profile = owned_profile($req);
        $ids = array_map(fn($id) => new ObjectId($id), array_values(array_filter($profile['viewers'] ?? [], valid_oid(...))));
        return array_map(fn($user) => ['account_id' => (string)$user['_id'], 'name' => $user['name']],
            c('users')->find(['_id' => ['$in' => $ids]], ['name' => 1]));
    });

    $r->post('/api/profiles/{profile_id}/viewers', function (Request $req) {
        $profile = owned_profile($req);
        $target = strtolower(body($req, ProfileShare())['account_id']);
        if ($target === $profile['user_id']) {
            fail(422, 'The owner already has access.');
        }
        if (!c('users')->findOne(['_id' => new ObjectId($target)], ['_id' => 1])) {
            fail(404, 'Check the SHOMOY account ID and try again.');
        }
        $scope = owned_active_filter($profile) + ['$or' => [['viewers' => $target], ['viewers.24' => ['$exists' => false]]]];
        if (!c('profiles')->updateOne($scope, ['$addToSet' => ['viewers' => $target]])['matched']) {
            fail(409, 'This profile is unavailable or already has 25 viewers.');
        }
        return ['granted' => true];
    });

    $r->delete('/api/profiles/{profile_id}/viewers/{account_id}', function (Request $req) {
        $profile = owned_profile($req);
        $accountId = $req->param('account_id');
        if (!valid_oid($accountId)) {
            fail(404, 'Account not found.');
        }
        update_member(owned_active_filter($profile), ['$pull' => ['viewers' => strtolower($accountId)]]);
        return ['revoked' => true];
    });

    $r->get('/api/profiles/{profile_id}', function (Request $req) {
        $profile = visible_profile($req);
        return profile_details($profile, query_str($req, 'record_id'), query_bool($req, 'include_results', true));
    });

    // Everything the dashboard shows, in one request instead of two.
    $r->get('/api/profiles/{profile_id}/dashboard', function (Request $req) {
        $profile = visible_profile($req);
        return ['documents' => profile_details($profile, null, false)['reports'],
            'schedule' => daily_medicine_schedule($profile, query_date($req, 'on'))];
    });

    $r->get('/api/profiles/{profile_id}/timeline', function (Request $req) {
        $profile = visible_profile($req);
        return build_timeline(c('reports')->find(['profile_id' => $profile['_id'], 'user_id' => $profile['user_id'],
            '$or' => [['status' => CONFIRMED], ['status' => ['$exists' => false]]]],
            ['filename' => 1, 'kind' => 1, 'review' => 1, 'status' => 1]));
    });
}
