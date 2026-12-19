<?php
declare(strict_types=1);

namespace Somoy;

use DateTimeImmutable;
use MongoDB\BSON\ObjectId;

const PERIODS = ['morning' => 'breakfast', 'noon' => 'lunch', 'evening' => 'snack', 'night' => 'dinner'];
const DEFAULT_MEALS = ['breakfast' => '08:00', 'lunch' => '13:30', 'snack' => '18:00', 'dinner' => '21:00'];
const REMINDER_LEAD_MINUTES = 30;
const SLOT_TEXT = [
    'morning' => ['সকালের ওষুধ', 'Morning medicines'],
    'noon' => ['দুপুরের ওষুধ', 'Lunch-time medicines'],
    'evening' => ['বিকেলের ওষুধ', 'Evening medicines'],
    'night' => ['রাতের ওষুধ', 'Night medicines'],
];

/** The hash that ties a medicine plan to one confirmed version of one prescription row. */
function source_version(array $review, int $lineIndex, int $revision = 0): string
{
    $line = $review['lines'][$lineIndex];
    $get = fn(string $key) => array_key_exists($key, $line) ? $line[$key] : '';
    $payload = [$revision, $review['recorded_on']];
    foreach (['label', 'value', 'detail', 'meal_instruction'] as $key) {
        $payload[] = $get($key);
    }
    $extra = array_map($get, ['medicine_type', 'dosage', 'duration', 'special_instruction']);
    if (array_filter($extra, fn($v) => t($v))) {
        array_push($payload, ...$extra);
    }
    if (t($review['confirmation_id'] ?? null)) {
        $payload[] = $review['confirmation_id'];
    }
    return hash('sha256', py_json($payload));
}

function plan_key(mixed $reportId, mixed $lineIndex, mixed $version): string
{
    return ($reportId === null ? '-' : (string)$reportId) . '|' . (int)$lineIndex . '|' . $version;
}

function meal_doses(array $basis, array $routine): array
{
    $doses = [];
    foreach ($basis['quantities'] as $period => $quantity) {
        $meal = PERIODS[$period];
        $mealAt = t($routine[$meal] ?? null) ? $routine[$meal] : DEFAULT_MEALS[$meal];
        [$hour, $minute] = array_map('intval', explode(':', $mealAt));
        $total = $hour * 60 + $minute + (int)$basis['offset'];
        if ($total < 0 || $total >= 1440) {
            return [];
        }
        $doses[] = ['at' => sprintf('%02d:%02d', intdiv($total, 60), $total % 60), 'period' => $period,
            'quantity' => $quantity, 'meal_at' => $mealAt];
    }
    if (count(array_unique(array_column($doses, 'at'))) !== count($doses)) {
        return [];
    }
    usort($doses, fn($a, $b) => strcmp($a['at'], $b['at']));
    return $doses;
}

function proposed_schedule(array $line, array $routine, string $start): array
{
    $analysis = analyze_prescription_line($line);
    $instructions = implode(' ', array_map(fn($k) => (string)($line[$k] ?? ''), ['detail', 'meal_instruction', 'special_instruction']));
    $instructions = casefold(bangla_digits(nfc($instructions)));
    $durationText = bangla_digits(nfc((string)(t($line['duration'] ?? null) ? $line['duration'] : ($line['detail'] ?? ''))));
    $durations = re_all(rx('(?<![\d.\-–])(\d{1,3})\s*(days?|weeks?|দিন|সপ্তাহ)(?!\w)', 'i'), $durationText);
    $duration = 0;
    if (count($durations) === 1 && !re_found(rx('\d\s*(?:[-–/]|or|বা)\s*\d+\s*(?:days?|weeks?|দিন|সপ্তাহ)', 'i'), $durationText)) {
        [$count, $unit] = [(int)$durations[0][1][0], $durations[0][2][0]];
        $duration = $count * ((str_starts_with(casefold($unit), 'week') || $unit === 'সপ্তাহ') ? 7 : 1);
    }
    $end = ($duration >= 1 && $duration <= 366) ? add_days($start, $duration - 1) : '';
    $result = ['doses' => [], 'ends_on' => $end, 'meal_basis' => null, 'quantities' => $analysis['quantities']];
    if (re_found(rx('\b(?:as needed|prn|sos|alternate days?|every other day|weekly|as directed)\b|প্রয়োজনে|প্রয়োজনে|একদিন পরপর'), $instructions)) {
        return $result + ['requires_special_schedule' => true];
    }
    $clocks = [];
    foreach (re_all(rx('(?<![\d:])([01]?\d|2[0-3]):([0-5]\d)\s*(am|pm)?(?![\d:])', 'i'), $instructions) as $m) {
        $hour = (int)$m[1][0];
        $meridiem = $m[3][0] ?? null;
        if ($meridiem !== null && $meridiem !== '') {
            if ($hour < 1 || $hour > 12) {
                return $result;
            }
            $hour = $hour % 12 + (strtolower($meridiem) === 'pm' ? 12 : 0);
        }
        $clocks[] = sprintf('%02d:%s', $hour, $m[2][0]);
    }
    $interval = re_match(rx('\bevery\s+(\d{1,2})\s*hours?\b|(\d{1,2})\s*ঘণ্টা\s*পর\s*পর'), $instructions);
    if ($clocks) {
        if ($interval) {
            $hours = (int)($interval[1][0] ?? $interval[2][0]);
            [$hour, $minute] = array_map('intval', explode(':', $clocks[0]));
            if (count($clocks) !== 1 || !in_array($hours, [3, 4, 6, 8, 12, 24], true) || $hour >= $hours) {
                return $result;
            }
            $clocks = [];
            for ($at = $hour; $at < 24; $at += $hours) {
                $clocks[] = sprintf('%02d:%02d', $at, $minute);
            }
        }
        if (!re_found(rx('\b(?:between|from\s+\d|or)\b|থেকে|বা\s+\d'), $instructions)) {
            $unique = array_values(array_unique($clocks));
            sort($unique, SORT_STRING);
            $result['doses'] = array_map(fn($at) => ['at' => $at, 'period' => 'special', 'quantity' => ''], $unique);
        }
        return $result;
    }
    if ($interval) {
        return $result;
    }
    $quantities = $analysis['quantities'];
    if (!$quantities) {
        $named = array_values(array_filter($analysis['slots'], fn($slot) => isset(PERIODS[$slot])));
        if (!$named || array_diff($analysis['slots'], array_keys(PERIODS))) {
            return $result;
        }
        if (re_found(rx('\b(?:bedtime|hs)\b|ঘুমানোর'), $instructions)) {
            return $result;
        }
        $quantities = array_fill_keys($named, '');
    }
    $basis = ['quantities' => $quantities, 'offset' => -REMINDER_LEAD_MINUTES];
    $result['doses'] = meal_doses($basis, $routine);
    if ($result['doses']) {
        $result['meal_basis'] = $basis;
    }
    $result['pattern'] = dose_pattern_text(implode(' ', array_map(fn($k) => (string)($line[$k] ?? ''), ['detail', 'dosage', 'value'])));
    return $result;
}

/** The doses a plan schedules on one day, with their status at $now. */
function slots(array $plan, string $day, DateTimeImmutable $now): array
{
    if (!(strcmp($plan['starts_on'], $day) <= 0 && strcmp($day, $plan['ends_on']) <= 0)) {
        return [];
    }
    $stoppedAt = array_key_exists('stopped_at', $plan) ? parse_iso($plan['stopped_at']) : null;
    $attributes = $plan['dose_attributes'] ?? [];
    $history = $plan['routine_history'] ?? [];
    ksort($history, SORT_STRING);
    foreach ($history as $effective => $routine) {
        $effective = (string)$effective;
        if (t($plan['meal_basis'] ?? null) && strcmp((string)($plan['routine_from'] ?? ''), $effective) < 0
            && strcmp($effective, $day) <= 0) {
            $attributes = meal_doses($plan['meal_basis'], $routine) ?: $attributes;
        }
    }
    $byTime = [];
    foreach ($attributes as $item) {
        $byTime[(string)$item['at']] = $item;
    }
    if ($byTime) {
        $times = array_map('strval', array_keys($byTime));
        sort($times, SORT_STRING);
    } else {
        $times = $plan['times'];
    }
    $events = [];
    foreach ($times as $slot) {
        $scheduled = at_dhaka($day, $slot);
        if ($stoppedAt && $scheduled >= $stoppedAt) {
            continue;
        }
        $status = $plan['dose_log'][$day][$slot] ?? null;
        $event = $byTime[$slot] ?? [];
        $event['at'] = $slot;
        $event['status'] = t($status) ? $status : ($scheduled <= $now ? 'due' : 'upcoming');
        $snoozed = $plan['snooze'][$day][$slot] ?? null;
        if ($event['status'] === 'due' && t($snoozed)) {
            $event['snoozed_until'] = $snoozed;
        }
        $events[] = $event;
    }
    return $events;
}

function adherence(array $plans, DateTimeImmutable $now): array
{
    $counts = ['taken' => 0, 'missed' => 0, 'skipped' => 0, 'unlogged' => 0];
    for ($offset = 0; $offset < 7; $offset++) {
        $day = add_days(today($now), -$offset);
        foreach ($plans as $plan) {
            foreach (slots($plan, $day, $now) as $dose) {
                if ($dose['status'] !== 'upcoming') {
                    $counts[$dose['status'] === 'due' ? 'unlogged' : $dose['status']]++;
                }
            }
        }
    }
    return $counts + ['due' => array_sum($counts)];
}

function daily_dose_history(array $plans, string $end, DateTimeImmutable $now): array
{
    $history = [];
    for ($offset = 6; $offset >= 0; $offset--) {
        $day = add_days($end, -$offset);
        $statuses = [];
        foreach ($plans as $plan) {
            foreach (slots($plan, $day, $now) as $dose) {
                if ($dose['status'] !== 'upcoming') {
                    $statuses[] = $dose['status'];
                }
            }
        }
        $count = array_count_values($statuses);
        $history[] = ['date' => $day, 'taken' => $count['taken'] ?? 0,
            'skipped' => $count['skipped'] ?? 0, 'missed' => $count['missed'] ?? 0, 'totalActive' => count($statuses)];
    }
    return $history;
}

function recorded_taken(array $plan): int
{
    $taken = 0;
    foreach ($plan['dose_log'] ?? [] as $day) {
        foreach ($day as $status) {
            $taken += $status === 'taken' ? 1 : 0;
        }
    }
    return $taken;
}

function doses_remaining(array $plan): ?int
{
    $total = $plan['supply_total'] ?? null;
    return $total === null ? null : max(0, (int)$total - recorded_taken($plan));
}

function slot_reminder_text(array $labels, ?string $period = null): array
{
    [$bn, $en] = SLOT_TEXT[$period] ?? ['ওষুধের সময়', 'Medicine time'];
    $names = implode(', ', $labels);
    return ['title' => "$bn · $en", 'bn' => "আপনাকে এখন খেতে হবে: $names", 'en' => "You need to take: $names"];
}

// ---------------------------------------------------------------------------------------------
// Plans
// ---------------------------------------------------------------------------------------------

/**
 * Verified medicines and their current plans. Pass an array as $allPlans to also receive every
 * stored plan, including stopped and superseded ones.
 * @return array{0: array, 1: array<string, array>, 2: array}
 */
function medicine_data(array $profile, ?array &$allPlans = null, ?array $records = null, ?array $storedPlans = null): array
{
    $scope = ['user_id' => $profile['user_id'], 'profile_id' => $profile['_id']];
    $records ??= c('reports')->find($scope + ['kind' => 'prescription'], ['review' => 1, 'status' => 1, 'review_revision' => 1]);
    $verified = [];
    foreach ($records as $record) {
        if (review_status($record) !== CONFIRMED) {
            continue;
        }
        $review = $record['review'];
        foreach ($review['lines'] as $index => $medicine) {
            if (t($medicine['label'] ?? null) && (t($medicine['value'] ?? null) || t($medicine['dosage'] ?? null))) {
                $version = source_version($review, $index, (int)($record['review_revision'] ?? 0));
                $verified[plan_key($record['_id'], $index, $version)] = array_merge($medicine, [
                    'report_id' => (string)$record['_id'], 'line_index' => $index,
                    'source_version' => $version, 'recorded_on' => $review['recorded_on'],
                ]);
            }
        }
    }
    $plans = [];
    foreach ($storedPlans ?? c('medicine_plans')->find($scope) as $plan) {
        if ($allPlans !== null) {
            $allPlans[] = $plan;
        }
        $key = plan_key($plan['report_id'], $plan['line_index'], $plan['source_version']);
        $manual = $plan['manual_confirmation'] ?? null;
        if ($plan['report_id'] === null && is_array($manual) && ($manual['verified_times'] ?? null) === true) {
            $verified[$key] = ['label' => $manual['label'], 'dosage' => $manual['dosage'],
                'meal_instruction' => $manual['meal_instruction']];
        }
        if (isset($verified[$key])) {
            $plan['routine_history'] = $profile['routine_history'] ?? [];
            $plans[] = $plan;
        }
    }
    return [$scope, $verified, $plans];
}

function refill_due(array $plan, string $today): bool
{
    $remaining = doses_remaining($plan);
    return t($plan['enabled']) && strcmp($plan['starts_on'], $today) <= 0 && strcmp($today, $plan['ends_on']) <= 0
        && $remaining !== null && $remaining <= $plan['refill_at'];
}

function owned_medicine_plan(string $planId, array $profile): array
{
    [$scope, , $plans] = medicine_data($profile);
    foreach ($plans as $plan) {
        if ((string)$plan['_id'] === $planId) {
            return [$scope + ['_id' => $plan['_id'], 'revision' => $plan['revision']], $plan];
        }
    }
    fail(404, 'No schedule for this confirmed prescription was found.');
}

function update_plan(array $query, array $update, string $action): array
{
    $changes = [];
    foreach ($update as $field => $value) {
        $changes[] = ['field' => $field, 'value' => $value];
    }
    $result = c('medicine_plans')->updateOne($query, ['$set' => $update, '$inc' => ['revision' => 1],
        '$push' => ['history' => ['action' => $action, 'at' => iso(clock_now()), 'changes' => $changes]]]);
    if (!$result['matched']) {
        fail(409, 'The schedule changed. Refresh it and try again.');
    }
    return ['saved' => true];
}

// ---------------------------------------------------------------------------------------------
// The older slot-based medicine dashboard (/medicines)
// ---------------------------------------------------------------------------------------------

const SLOT_WINDOWS = ['morning' => [8, 0], 'noon' => [13, 0], 'evening' => [18, 0], 'night' => [21, 0], 'daily' => [9, 0]];
const UNSCHEDULED_SLOTS = ['as_needed', 'other'];
const REMINDER_PRIORITY = ['overdue' => 0, 'due_now' => 1, 'upcoming' => 2];
const STATE_LABELS = [
    'overdue' => ['bn' => 'সময় পেরিয়ে গেছে', 'en' => 'Overdue'],
    'due_now' => ['bn' => 'এখন খাওয়ার সময়', 'en' => 'Due now'],
    'upcoming' => ['bn' => 'পরবর্তী ডোজ', 'en' => 'Upcoming'],
];

function medicine_key(string $label): string
{
    return squash(casefold($label));
}

function slot_reminder_state(string $slot, DateTimeImmutable $now, string $doseStatus = 'pending'): array
{
    $window = SLOT_WINDOWS[$slot] ?? null;
    $scheduled = $window ? sprintf('%02d:%02d', ...$window) : null;
    if ($doseStatus !== 'pending') {
        return ['state' => 'completed', 'scheduled_time' => $scheduled];
    }
    if (!$window) {
        return ['state' => 'unscheduled', 'scheduled_time' => null];
    }
    $target = $now->setTime($window[0], $window[1]);
    if ($now < $target->modify('-30 minutes')) {
        $state = 'upcoming';
    } elseif ($now <= $target->modify('+90 minutes')) {
        $state = 'due_now';
    } else {
        $state = 'overdue';
    }
    return ['state' => $state, 'scheduled_time' => $scheduled];
}

function validate_confirmed_medicine(?array $record, string $label): array
{
    if (!$record || ($record['kind'] ?? null) !== 'prescription') {
        fail(404, 'Prescription not found.');
    }
    if (review_status($record) !== CONFIRMED) {
        fail(409, 'Check and confirm the prescription before tracking medicines.');
    }
    $target = medicine_key($label);
    foreach ($record['review']['lines'] as $line) {
        if (medicine_key($line['label']) === $target) {
            return [$record, $line];
        }
    }
    fail(404, 'Medicine not found in this confirmed prescription.');
}

function build_medicine_dashboard(array $records, array $doseLogs, array $supplies, string $date): array
{
    $now = clock_now();
    $base = build_medicine_schedule($records);
    $schedule = $base['schedule'];
    $prescriptions = $base['prescriptions'];
    $logs = [];
    foreach ($doseLogs as $log) {
        if ((string)($log['date'] ?? '') === $date) {
            $logs[sid($log['prescription_id'] ?? '') . '|' . sid($log['medicine_key'] ?? '') . '|' . sid($log['slot'] ?? '')] = $log;
        }
    }
    $supplyLookup = [];
    foreach ($supplies as $item) {
        $supplyLookup[sid($item['prescription_id'] ?? '') . '|' . sid($item['medicine_key'] ?? '')] = [
            'remaining_units' => (int)($item['remaining_units'] ?? 0),
            'refill_threshold' => (int)($item['refill_threshold'] ?? 5),
            'unit_label' => $item['unit_label'] ?? 'doses',
        ];
    }
    $confirmedKeys = [];
    foreach ($prescriptions as &$prescription) {
        foreach ($prescription['lines'] as &$line) {
            $key = $prescription['id'] . '|' . medicine_key($line['label']);
            $confirmedKeys[$key] = true;
            $line['supply'] = $supplyLookup[$key] ?? null;
        }
        unset($line);
    }
    unset($prescription);

    $reminders = [];
    $counts = ['taken' => 0, 'missed' => 0, 'skipped' => 0, 'pending' => 0];
    foreach ($schedule as &$group) {
        $slot = $group['slot'];
        foreach ($group['items'] as &$item) {
            $medKey = medicine_key($item['label']);
            $log = $logs[$item['prescription_id'] . '|' . $medKey . '|' . $slot] ?? null;
            $item['dose_status'] = $log ? $log['status'] : 'pending';
            $item['logged_at'] = $log ? ($log['logged_at'] ?? null) : null;
            $item['supply'] = $supplyLookup[$item['prescription_id'] . '|' . $medKey] ?? null;

            $timing = slot_reminder_state($slot, $now, $item['dose_status']);
            $item['reminder_state'] = $timing['state'];
            $item['scheduled_time'] = $timing['scheduled_time'];
            if (isset(REMINDER_PRIORITY[$timing['state']])) {
                $text = STATE_LABELS[$timing['state']];
                $reminders[] = [
                    'prescription_id' => $item['prescription_id'], 'label' => $item['label'], 'value' => $item['value'],
                    'slot' => $slot, 'slot_title' => $group['title'], 'scheduled_time' => $timing['scheduled_time'],
                    'state' => $timing['state'], 'state_label' => $text, 'meal_instruction' => $item['meal_instruction'] ?? null,
                    'message' => [
                        'en' => "{$text['en']} ({$timing['scheduled_time']}): {$item['label']} ({$item['value']})",
                        'bn' => "{$text['bn']} ({$timing['scheduled_time']}): {$item['label']} ({$item['value']})",
                    ],
                ];
            }
            if (!in_array($slot, UNSCHEDULED_SLOTS, true)) {
                $counts[isset($counts[$item['dose_status']]) ? $item['dose_status'] : 'pending']++;
            }
        }
        unset($item);
    }
    unset($group);
    usort($reminders, fn($a, $b) => cmp([REMINDER_PRIORITY[$a['state']], $a['scheduled_time'] ?? ''],
        [REMINDER_PRIORITY[$b['state']], $b['scheduled_time'] ?? '']));

    $total = array_sum($counts);
    $alerts = [];
    foreach ($supplies as $supply) {
        $key = sid($supply['prescription_id'] ?? '') . '|' . sid($supply['medicine_key'] ?? '');
        if (!isset($confirmedKeys[$key])) {
            continue;
        }
        $remaining = (int)($supply['remaining_units'] ?? 0);
        $threshold = (int)($supply['refill_threshold'] ?? 5);
        if ($remaining > $threshold) {
            continue;
        }
        $label = $supply['label'] ?? 'Medicine';
        $unit = $supply['unit_label'] ?? 'doses';
        $severity = $remaining === 0 ? 'empty' : 'low';
        $message = $severity === 'empty'
            ? ['en' => "$label: out of stock (0 $unit left). Refill needed.", 'bn' => "$label: মজুত শেষ (০ $unit বাকি)। দ্রুত রিফিল প্রয়োজন।"]
            : ['en' => "$label: running low ($remaining $unit left, alert at $threshold).", 'bn' => "$label: মজুত কমে গেছে ($remaining $unit বাকি, সীমা $threshold)।"];
        $alerts[] = ['prescription_id' => sid($supply['prescription_id'] ?? ''), 'label' => $label, 'remaining_units' => $remaining,
            'refill_threshold' => $threshold, 'unit_label' => $unit, 'severity' => $severity,
            'message' => ['en' => $message['en'], 'bn' => $message['bn']]];
    }
    usort($alerts, fn($a, $b) => cmp([$a['severity'] === 'empty' ? 0 : 1, $a['remaining_units']],
        [$b['severity'] === 'empty' ? 0 : 1, $b['remaining_units']]));

    return [
        'date' => $date,
        'adherence' => ['total' => $total, 'taken' => $counts['taken'], 'missed' => $counts['missed'],
            'skipped' => $counts['skipped'], 'pending' => $counts['pending'],
            'rate_percent' => $total > 0 ? (int)round($counts['taken'] / $total * 100, 0, PHP_ROUND_HALF_EVEN) : null],
        'reminders' => $reminders,
        'refill_alerts' => $alerts,
        'schedule' => $schedule,
        'prescriptions' => $prescriptions,
    ];
}

function find_owned_prescription(array $profile, string $prescriptionId): ?array
{
    if (!valid_oid($prescriptionId)) {
        return null;
    }
    return c('reports')->findOne(['_id' => new ObjectId($prescriptionId), 'profile_id' => $profile['_id'],
        'user_id' => $profile['user_id']], ['kind' => 1, 'status' => 1, 'review' => 1]);
}

function record_dose_log(array $profile, array $record, array $line, string $slot, string $status, string $date): array
{
    $analyzed = analyze_prescription_line($line);
    if (!in_array($slot, $analyzed['slots'] ?: ['other'], true)) {
        fail(422, 'This medicine is not scheduled for the selected time slot.');
    }
    $medKey = medicine_key($line['label']);
    $rxId = (string)$record['_id'];
    $loggedAt = iso(clock_now());
    $query = ['user_id' => $profile['user_id'], 'profile_id' => $profile['_id'], 'prescription_id' => $rxId,
        'medicine_key' => $medKey, 'slot' => $slot, 'date' => $date];
    $existing = c('dose_logs')->findOne($query, ['status' => 1]);
    $previous = $existing['status'] ?? null;
    c('dose_logs')->updateOne($query, ['$set' => ['label' => $line['label'], 'value' => $line['value'],
        'status' => $status, 'logged_at' => $loggedAt], '$setOnInsert' => $query], true);

    // Adjust tracked supply only when crossing the "taken" boundary.
    $supplyQuery = ['user_id' => $profile['user_id'], 'profile_id' => $profile['_id'], 'prescription_id' => $rxId,
        'medicine_key' => $medKey];
    $supply = c('medicine_supplies')->findOne($supplyQuery, ['remaining_units' => 1]);
    if ($supply !== null) {
        $units = (int)($supply['remaining_units'] ?? 0);
        if ($previous !== 'taken' && $status === 'taken') {
            c('medicine_supplies')->updateOne($supplyQuery, ['$set' => ['remaining_units' => max(0, $units - 1), 'updated_at' => $loggedAt]]);
        } elseif ($previous === 'taken' && $status !== 'taken') {
            c('medicine_supplies')->updateOne($supplyQuery, ['$set' => ['remaining_units' => $units + 1, 'updated_at' => $loggedAt]]);
        }
    }
    return ['date' => $date, 'prescription_id' => $rxId, 'label' => $line['label'], 'slot' => $slot,
        'status' => $status, 'logged_at' => $loggedAt];
}

function upsert_medicine_supply(array $profile, array $record, array $line, int $remaining, int $threshold, string $unit): array
{
    $rxId = (string)$record['_id'];
    $query = ['user_id' => $profile['user_id'], 'profile_id' => $profile['_id'], 'prescription_id' => $rxId,
        'medicine_key' => medicine_key($line['label'])];
    c('medicine_supplies')->updateOne($query, ['$set' => ['label' => $line['label'], 'remaining_units' => $remaining,
        'refill_threshold' => $threshold, 'unit_label' => strip($unit), 'updated_at' => iso(clock_now())],
        '$setOnInsert' => $query], true);
    return ['prescription_id' => $rxId, 'label' => $line['label'], 'remaining_units' => $remaining,
        'refill_threshold' => $threshold, 'unit_label' => strip($unit), 'needs_refill' => $remaining <= $threshold];
}
