<?php
declare(strict_types=1);

namespace Somoy;

use MongoDB\BSON\ObjectId;

function daily_medicine_schedule(array $profile, ?string $on = null, bool $includeDailyHistory = false): array
{
    $now = clock_now();
    $today = today($now);
    $day = $on ?? $today;
    $viewer = ($profile['access'] ?? null) === 'viewer';
    // Owners also see history, which comes from the same plan query.
    $historical = $viewer ? null : [];
    [, $verified, $plans] = medicine_data($profile, $historical);
    $routine = profile_routine($profile);
    $history = [];
    $currentIds = [];
    foreach ($plans as $plan) {
        $currentIds[(string)$plan['_id']] = true;
    }
    foreach ($historical ?? [] as $plan) {
        $superseded = !isset($currentIds[(string)$plan['_id']]);
        $stopped = array_key_exists('stopped_at', $plan);
        if ($superseded || strcmp($plan['ends_on'], $today) < 0 || $stopped) {
            $history[] = ['id' => (string)$plan['_id'], 'report_id' => $plan['report_id'] ? (string)$plan['report_id'] : null,
                'label' => $plan['source_label'] ?? 'Earlier medication schedule', 'ends_on' => $plan['ends_on'],
                'status' => $superseded ? 'superseded' : ($stopped ? 'stopped' : 'completed')];
        }
    }
    $scheduled = [];
    foreach ($plans as $plan) {
        $scheduled[plan_key($plan['report_id'], $plan['line_index'], $plan['source_version'])] = true;
    }
    $result = $includeDailyHistory ? ['daily_history' => daily_dose_history($plans, $day, $now)] : [];
    $todayDue = 0;
    foreach ($plans as $plan) {
        foreach (slots($plan, $today, $now) as $dose) {
            $todayDue += $dose['status'] === 'due' ? 1 : 0;
        }
    }
    $lines = [];
    if (!$viewer) {
        foreach ($verified as $key => $medicine) {
            if (isset($medicine['report_id']) && !isset($scheduled[$key])) {
                $lines[] = $medicine + ['proposal' => proposed_schedule($medicine, $routine, $today)];
            }
        }
    }
    $planViews = [];
    foreach ($plans as $plan) {
        $doses = slots($plan, $day, $now);
        $active = t($plan['enabled']) && strcmp($plan['ends_on'], $today) >= 0;
        if ($active || $doses) {
            $planViews[] = array_merge($verified[plan_key($plan['report_id'], $plan['line_index'], $plan['source_version'])], [
                'id' => (string)$plan['_id'], 'starts_on' => $plan['starts_on'], 'ends_on' => $plan['ends_on'],
                'active' => $active, 'doses' => $doses, 'remaining' => doses_remaining($plan), 'refill_at' => $plan['refill_at'],
                'refill_due' => refill_due($plan, $today),
            ]);
        }
    }
    usort($history, fn($a, $b) => strcmp($b['ends_on'], $a['ends_on']));
    return $result + [
        'today' => $today, 'on' => $day, 'timezone' => 'Asia/Dhaka', 'adherence' => adherence($plans, $now),
        'server_now' => iso($now), 'routine' => $viewer ? null : $routine,
        'reminders_enabled' => !$viewer && (!array_key_exists('routine', $profile) || t($routine['reminders'])),
        'today_due' => $todayDue,
        'prescription_lines' => $lines,
        'plans' => $planViews,
        'history' => $history,
    ];
}

function medicine_routes(Router $r): void
{
    $r->get('/api/profiles/{profile_id}/medicines', function (Request $req) {
        $profile = owned_profile($req);
        $date = query_date($req, 'day') ?? today();
        $base = ['profile_id' => $profile['_id'], 'user_id' => $profile['user_id']];
        return build_medicine_dashboard(
            c('reports')->find($base + ['kind' => 'prescription'], ['filename' => 1, 'kind' => 1, 'review' => 1, 'status' => 1]),
            c('dose_logs')->find($base + ['date' => $date]),
            c('medicine_supplies')->find($base),
            $date,
        );
    });

    $r->post('/api/profiles/{profile_id}/medicines/dose', function (Request $req) {
        $profile = owned_profile($req);
        $payload = body($req, DoseLogRequest());
        [$record, $line] = validate_confirmed_medicine(find_owned_prescription($profile, $payload['prescription_id']), $payload['label']);
        return record_dose_log($profile, $record, $line, $payload['slot'], $payload['status'], $payload['day'] ?? today());
    });

    $r->post('/api/profiles/{profile_id}/medicines/supply', function (Request $req) {
        $profile = owned_profile($req);
        $payload = body($req, SupplyUpdateRequest());
        [$record, $line] = validate_confirmed_medicine(find_owned_prescription($profile, $payload['prescription_id']), $payload['label']);
        return upsert_medicine_supply($profile, $record, $line, $payload['remaining_units'], $payload['refill_threshold'], $payload['unit_label']);
    });

    $r->get('/api/profiles/{profile_id}/medicine-schedule', function (Request $req) {
        $profile = visible_profile($req);
        return daily_medicine_schedule($profile, query_date($req, 'on'), query_bool($req, 'include_daily_history'));
    });

    $r->get('/api/medicine-summary', function (Request $req) {
        $uid = owner($req);
        $now = clock_now();
        $today = today($now);
        $members = c('profiles')->find(['user_id' => $uid] + ACTIVE_PROFILE, ['user_id' => 1]);
        $ids = array_map(fn($p) => $p['_id'], $members);
        // Two queries for the whole family instead of two per member.
        $records = [];
        $stored = [];
        foreach (c('reports')->find(['user_id' => $uid, 'profile_id' => ['$in' => $ids], 'kind' => 'prescription'],
            ['review' => 1, 'status' => 1, 'review_revision' => 1, 'profile_id' => 1]) as $record) {
            $records[(string)$record['profile_id']][] = $record;
        }
        foreach (c('medicine_plans')->find(['user_id' => $uid, 'profile_id' => ['$in' => $ids]]) as $plan) {
            $stored[(string)$plan['profile_id']][] = $plan;
        }
        $result = [];
        foreach ($members as $profile) {
            $id = (string)$profile['_id'];
            $none = null;
            [, , $plans] = medicine_data($profile, $none, $records[$id] ?? [], $stored[$id] ?? []);
            $due = 0;
            foreach ($plans as $plan) {
                foreach (slots($plan, $today, $now) as $dose) {
                    $due += $dose['status'] === 'due' ? 1 : 0;
                }
            }
            $result[] = ['profile_id' => $id, 'today' => $today, 'adherence' => adherence($plans, $now),
                'refills' => count(array_filter($plans, fn($plan) => refill_due($plan, $today))), 'due_today' => $due];
        }
        return $result;
    });

    $r->post('/api/profiles/{profile_id}/medicine-schedule', function (Request $req) {
        $profile = owned_profile($req);
        $data = body($req, ScheduleForm());
        $now = clock_now();
        $today = today($now);
        if (strcmp($data['starts_on'], $today) < 0) {
            fail(422, 'Choose today or a future start date in Dhaka time.');
        }
        [$scope, $verified] = medicine_data($profile);
        $reportId = oid_or_null($data['report_id']);
        $key = plan_key($reportId, $data['line_index'], $data['source_version']);
        if (!isset($verified[$key])) {
            fail(409, 'Review the current confirmed prescription before scheduling this medicine.');
        }
        $plans = c('medicine_plans');
        $source = $scope + ['report_id' => $reportId, 'line_index' => $data['line_index'], 'source_version' => $data['source_version']];
        $proposed = proposed_schedule($verified[$key], profile_routine($profile), $data['starts_on']);
        if (!empty($proposed['requires_special_schedule'])) {
            fail(422, 'These instructions do not describe a regular daily schedule. Refer to the confirmed prescription.');
        }
        $times = $data['times'];
        sort($times, SORT_STRING);
        $attributes = array_column($proposed['doses'], 'at') === $times ? $proposed['doses'] : [];
        if ($data['follow_meals'] && !($attributes && $proposed['meal_basis'])) {
            fail(422, 'Check the proposed meal-based times before using the meal routine.');
        }
        $plans->updateMany($source + ['enabled' => true, 'ends_on' => ['$lt' => $today]], ['$set' => ['enabled' => false]]);
        $plan = $source + ['times' => $times, 'starts_on' => $data['starts_on'], 'ends_on' => $data['ends_on'],
            'supply_total' => $data['doses_on_hand'], 'refill_at' => $data['refill_at'], 'enabled' => true, 'revision' => 0,
            'source_label' => $verified[$key]['label'], 'history' => [['action' => 'created', 'at' => iso($now)]]];
        if ($attributes) {
            $plan['dose_attributes'] = $attributes;
        }
        if ($data['follow_meals']) {
            $plan['meal_basis'] = $proposed['meal_basis'];
            $plan['routine_from'] = $today;
        }
        try {
            $id = $plans->insertOne($plan);
        } catch (DuplicateKey) {
            $existing = $plans->findOne($source + ['enabled' => true]);
            if ($existing) {
                $same = true;
                foreach (['times', 'starts_on', 'ends_on', 'supply_total', 'refill_at'] as $field) {
                    $same = $same && ($existing[$field] ?? null) == $plan[$field];
                }
                if ($same && t($existing['meal_basis'] ?? null) === $data['follow_meals']) {
                    return ['id' => (string)$existing['_id']];
                }
            }
            fail(409, 'Stop the current schedule for this prescription row before adding another.');
        }
        queue_calendar_sync($profile);
        return ['id' => (string)$id];
    }, 201);

    $r->post('/api/profiles/{profile_id}/medicine-schedule/manual', function (Request $req) {
        $profile = owned_profile($req);
        $data = body($req, ManualSchedule());
        $now = clock_now();
        if (strcmp($data['starts_on'], today($now)) < 0) {
            fail(422, 'Choose today or a future start date in Dhaka time.');
        }
        $submitted = $data;
        unset($submitted['submission_id']);
        foreach (['label', 'dosage', 'meal_instruction'] as $field) {
            $submitted[$field] = strip($submitted[$field]);
        }
        sort($submitted['times'], SORT_STRING);
        $source = ['profile_id' => $profile['_id'], 'user_id' => $profile['user_id'], 'report_id' => null, 'line_index' => 0,
            'source_version' => hash('sha256', $data['submission_id'])];
        $planId = new ObjectId(substr(hash('sha256', "{$profile['_id']}:{$data['submission_id']}"), 0, 24));
        $plan = $source + ['_id' => $planId, 'manual_confirmation' => $submitted, 'source_label' => $submitted['label'],
            'times' => $submitted['times'], 'starts_on' => $submitted['starts_on'], 'ends_on' => $submitted['ends_on'],
            'supply_total' => null, 'refill_at' => 3, 'enabled' => true, 'revision' => 0,
            'history' => [['action' => 'created', 'at' => iso($now)]]];
        try {
            c('medicine_plans')->insertOne($plan);
        } catch (DuplicateKey) {
            $existing = c('medicine_plans')->findOne($source + ['_id' => $planId], ['manual_confirmation' => 1]);
            if ($existing === null || $existing['manual_confirmation'] != $submitted) {
                fail(409, 'This entry was already submitted. Reopen the form to add a different medicine.');
            }
        }
        queue_calendar_sync($profile);
        return ['id' => (string)$planId];
    }, 201);

    $r->post('/api/profiles/{profile_id}/medicine-schedule/{plan_id}/dose', function (Request $req) {
        $profile = owned_profile($req);
        $data = body($req, DoseLog());
        [$query, $plan] = owned_medicine_plan($req->param('plan_id'), $profile);
        $due = array_filter(slots($plan, $data['on'], clock_now()), fn($d) => $d['at'] === $data['at'] && $d['status'] !== 'upcoming');
        if (!$due) {
            fail(422, 'Choose a scheduled dose that is already due.');
        }
        return update_plan($query, ["dose_log.{$data['on']}.{$data['at']}" => $data['status']], 'dose_logged');
    });

    $r->post('/api/profiles/{profile_id}/medicine-schedule/{plan_id}/supply', function (Request $req) {
        $profile = owned_profile($req);
        $data = body($req, Supply());
        [$query, $plan] = owned_medicine_plan($req->param('plan_id'), $profile);
        if (!t($plan['enabled']) || strcmp($plan['ends_on'], today()) < 0) {
            fail(409, 'Only an active schedule can track a refill.');
        }
        $total = $data['doses_on_hand'] === null ? null : $data['doses_on_hand'] + recorded_taken($plan);
        return update_plan($query, ['supply_total' => $total, 'refill_at' => $data['refill_at']], 'supply_updated');
    });

    $r->post('/api/profiles/{profile_id}/medicine-schedule/{plan_id}/snooze', function (Request $req) {
        $profile = owned_profile($req);
        $data = body($req, SnoozeDose());
        [$query, $plan] = owned_medicine_plan($req->param('plan_id'), $profile);
        $now = clock_now();
        $due = array_filter(slots($plan, $data['on'], $now), fn($d) => $d['at'] === $data['at'] && $d['status'] === 'due');
        if ($data['on'] !== today($now) || !$due) {
            fail(422, "Choose a due dose from today's schedule.");
        }
        $until = iso($now->modify('+10 minutes'));
        return update_plan($query, ["snooze.{$data['on']}.{$data['at']}" => $until], 'snoozed') + ['snoozed_until' => $until];
    });

    $r->post('/api/profiles/{profile_id}/medicine-schedule/{plan_id}/stop', function (Request $req) {
        $profile = owned_profile($req);
        [$query, $plan] = owned_medicine_plan($req->param('plan_id'), $profile);
        if (!t($plan['enabled'])) {
            return ['saved' => true];
        }
        $result = update_plan($query, ['enabled' => false, 'stopped_at' => iso(clock_now())], 'stopped');
        queue_calendar_sync($profile);
        return $result;
    });
}
