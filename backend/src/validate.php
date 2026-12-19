<?php
declare(strict_types=1);

namespace Somoy;

/** A 422 with FastAPI's error list. */
final class Invalid extends \Exception
{
    public function __construct(public array $errors)
    {
        parent::__construct('Validation failed');
    }
}

final class Missing
{
}

function missing(): Missing
{
    static $value;
    return $value ??= new Missing();
}

const CLOCK = '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$';

function parse_bool(mixed $value): ?bool
{
    if (is_bool($value)) {
        return $value;
    }
    if ($value === 0 || $value === 1 || $value === 0.0 || $value === 1.0) {
        return (bool)$value;
    }
    if (is_string($value)) {
        $text = strtolower(trim($value));
        if (in_array($text, ['1', 'on', 't', 'true', 'y', 'yes'], true)) {
            return true;
        }
        if (in_array($text, ['0', 'off', 'f', 'false', 'n', 'no'], true)) {
            return false;
        }
    }
    return null;
}

function choices_text(array $choices): string
{
    $quoted = array_map(fn($c) => "'$c'", $choices);
    $last = array_pop($quoted);
    return $quoted ? implode(', ', $quoted) . " or $last" : $last;
}

function plural(int $n, string $word): string
{
    return $n === 1 ? $word : $word . 's';
}

/**
 * Validates a JSON value against a field spec and returns the cleaned value.
 * Specs: ['str', min?, max?, pattern?], ['int', ge?, le?, lt?], 'bool', 'date', 'clock', ['enum', [...]],
 * 'true' (Literal[True]), ['list', itemSpec, min?, max?], ['model', fields, check?], 'dict'.
 * Field options: default, nullable.
 */
function check_value(mixed $value, array $spec, array $loc, array &$errors): mixed
{
    $type = $spec['type'];
    $error = function (string $kind, string $msg, array $ctx = []) use (&$errors, $loc, $value) {
        $entry = ['type' => $kind, 'loc' => $loc, 'msg' => $msg, 'input' => $value];
        if ($ctx) {
            $entry['ctx'] = $ctx;
        }
        $errors[] = $entry;
        return null;
    };
    if ($value === null && !empty($spec['nullable'])) {
        return null;
    }
    switch ($type) {
        case 'str':
        case 'clock':
            if (!is_string($value)) {
                return $error('string_type', 'Input should be a valid string');
            }
            $length = clen($value);
            if (isset($spec['min']) && $length < $spec['min']) {
                return $error('string_too_short', "String should have at least {$spec['min']} " . plural($spec['min'], 'character'), ['min_length' => $spec['min']]);
            }
            if (isset($spec['max']) && $length > $spec['max']) {
                return $error('string_too_long', "String should have at most {$spec['max']} " . plural($spec['max'], 'character'), ['max_length' => $spec['max']]);
            }
            $pattern = $type === 'clock' ? CLOCK : ($spec['pattern'] ?? null);
            if ($pattern !== null && !preg_match('~' . str_replace('~', '\~', $pattern) . '~u', $value)) {
                return $error('string_pattern_mismatch', "String should match pattern '$pattern'", ['pattern' => $pattern]);
            }
            return $value;
        case 'int':
            if (is_float($value) && floor($value) === $value && abs($value) < 1e15) {
                $value = (int)$value;
            } elseif (is_string($value) && preg_match('~^\s*[+-]?\d+\s*$~', $value)) {
                $value = (int)trim($value);
            }
            if (!is_int($value)) {
                return $error('int_type', 'Input should be a valid integer');
            }
            if (isset($spec['ge']) && $value < $spec['ge']) {
                return $error('greater_than_equal', "Input should be greater than or equal to {$spec['ge']}", ['ge' => $spec['ge']]);
            }
            if (isset($spec['le']) && $value > $spec['le']) {
                return $error('less_than_equal', "Input should be less than or equal to {$spec['le']}", ['le' => $spec['le']]);
            }
            if (isset($spec['lt']) && $value >= $spec['lt']) {
                return $error('less_than', "Input should be less than {$spec['lt']}", ['lt' => $spec['lt']]);
            }
            return $value;
        case 'bool':
            $parsed = parse_bool($value);
            return $parsed ?? $error('bool_type', 'Input should be a valid boolean');
        case 'true':
            return $value === true ? true : $error('literal_error', 'Input should be True', ['expected' => 'True']);
        case 'date':
            if (!is_string($value)) {
                return $error('date_type', 'Input should be a valid date');
            }
            return valid_date($value) ? $value : $error('date_from_datetime_parsing', 'Input should be a valid date in the format YYYY-MM-DD');
        case 'enum':
            if (!in_array($value, $spec['values'], true)) {
                return $error('literal_error', 'Input should be ' . choices_text($spec['values']), ['expected' => choices_text($spec['values'])]);
            }
            return $value;
        case 'dict':
            if (!is_array($value) || ($value !== [] && array_is_list($value))) {
                return $error('dict_type', 'Input should be a valid dictionary');
            }
            return $value;
        case 'list':
            if (!is_array($value) || !array_is_list($value)) {
                return $error('list_type', 'Input should be a valid list');
            }
            $count = count($value);
            if (isset($spec['min']) && $count < $spec['min']) {
                return $error('too_short', "List should have at least {$spec['min']} " . plural($spec['min'], 'item') . " after validation, not $count");
            }
            if (isset($spec['max']) && $count > $spec['max']) {
                return $error('too_long', "List should have at most {$spec['max']} " . plural($spec['max'], 'item') . " after validation, not $count");
            }
            $before = count($errors);
            $items = [];
            foreach ($value as $index => $item) {
                $items[] = check_value($item, $spec['items'], [...$loc, $index], $errors);
            }
            return count($errors) === $before ? $items : null;
        case 'model':
            if (!is_array($value) || ($value !== [] && array_is_list($value))) {
                return $error('model_attributes_type', 'Input should be a valid dictionary or object to extract fields from');
            }
            $before = count($errors);
            $clean = [];
            foreach ($spec['fields'] as $name => $field) {
                if (!array_key_exists($name, $value)) {
                    if (array_key_exists('default', $field)) {
                        $clean[$name] = $field['default'];
                        continue;
                    }
                    $errors[] = ['type' => 'missing', 'loc' => [...$loc, $name], 'msg' => 'Field required', 'input' => $value];
                    continue;
                }
                $clean[$name] = check_value($value[$name], $field, [...$loc, $name], $errors);
            }
            if (count($errors) !== $before) {
                return null;
            }
            if (isset($spec['check']) && ($message = ($spec['check'])($clean)) !== null) {
                return $error('value_error', "Value error, $message", ['error' => []]);
            }
            return $clean;
    }
    throw new \LogicException("Unknown spec type $type");
}

/** Validates a request body (FastAPI's single body model) and raises Invalid with every error. */
function body(Request $request, array $spec, bool $optional = false): mixed
{
    $value = $request->json();
    if ($value instanceof Missing) {
        if ($optional) {
            return null;
        }
        throw new Invalid([['type' => 'missing', 'loc' => ['body'], 'msg' => 'Field required', 'input' => null]]);
    }
    $errors = [];
    $clean = check_value($value, $spec, ['body'], $errors);
    if ($errors) {
        throw new Invalid($errors);
    }
    return $clean;
}

function validated(mixed $value, array $spec): ?array
{
    $errors = [];
    $clean = check_value($value, $spec, [], $errors);
    return $errors ? null : $clean;
}

// Field builders --------------------------------------------------------------------------------

function s(?int $min = null, ?int $max = null, ?string $pattern = null, array $extra = []): array
{
    return ['type' => 'str', 'min' => $min, 'max' => $max, 'pattern' => $pattern] + $extra;
}

function i(?int $ge = null, ?int $le = null, ?int $lt = null, array $extra = []): array
{
    return array_filter(['type' => 'int', 'ge' => $ge, 'le' => $le, 'lt' => $lt], fn($v) => $v !== null) + $extra;
}

function opt(array $spec, mixed $default): array
{
    return $spec + ['default' => $default];
}

function nullable(array $spec, mixed $default = null): array
{
    return $spec + ['nullable' => true, 'default' => $default];
}

function model(array $fields, ?callable $check = null): array
{
    return ['type' => 'model', 'fields' => $fields, 'check' => $check];
}

function list_of(array $items, ?int $min = null, ?int $max = null): array
{
    return array_filter(['type' => 'list', 'items' => $items, 'min' => $min, 'max' => $max], fn($v) => $v !== null);
}

function enum(array $values): array
{
    return ['type' => 'enum', 'values' => $values];
}

const T_BOOL = ['type' => 'bool'];
const T_DATE = ['type' => 'date'];
const T_CLOCK = ['type' => 'clock'];
const T_TRUE = ['type' => 'true'];
const T_DICT = ['type' => 'dict'];

// Request models ---------------------------------------------------------------------------------

function DailyRoutine(): array
{
    return model([
        'breakfast' => opt(T_CLOCK, '08:00'), 'lunch' => opt(T_CLOCK, '13:30'),
        'snack' => opt(T_CLOCK, '18:00'), 'dinner' => opt(T_CLOCK, '21:00'),
        'reminders' => opt(T_BOOL, false),
    ]);
}

function default_routine(): array
{
    return ['breakfast' => '08:00', 'lunch' => '13:30', 'snack' => '18:00', 'dinner' => '21:00', 'reminders' => false];
}

function AccountPreferences(): array
{
    return model([
        'care_mode' => opt(enum(['self', 'family', 'both']), 'family'),
        'routine' => opt(DailyRoutine(), default_routine()),
    ]);
}

function default_preferences(): array
{
    return ['care_mode' => 'family', 'routine' => default_routine()];
}

function FirebaseSession(): array
{
    return model([
        'id_token' => s(1, 8192),
        'name' => opt(s(null, 120), ''),
        'preferences' => opt(AccountPreferences(), default_preferences()),
        'previous_password' => opt(s(null, 256), ''),
    ]);
}

function AssistantQuestion(): array
{
    return model([
        'allow_cloud' => opt('bool', false),
        'question' => s(1, 320, '\S'),
        'language' => opt(enum(['bn', 'en']), 'bn'),
        'context' => opt(list_of(s(null, 320), null, 4), []),
        'chat_id' => nullable(s(null, 24)),
    ]);
}

function ReviewedLine(): array
{
    return model([
        'label' => s(1, 160, '\S'),
        'value' => opt(s(null, 250), ''),
        'detail' => opt(s(null, 250), ''),
        'meal_instruction' => opt(s(null, 250), ''),
        'medicine_type' => opt(s(null, 60), ''),
        'dosage' => opt(s(null, 120), ''),
        'duration' => opt(s(null, 120), ''),
        'special_instruction' => opt(s(null, 250), ''),
    ]);
}

function record_review_fields(): array
{
    return [
        'recorded_on' => T_DATE,
        'lines' => list_of(ReviewedLine(), 1, 100),
        'verified_against_original' => T_TRUE,
        'doctor' => opt(s(null, 120), ''),
    ];
}

function RecordReview(): array
{
    return model(record_review_fields());
}

function PrescriptionReview(): array
{
    return model(record_review_fields() + [
        'confirmation_id' => s(null, null, '^[0-9a-f-]{36}$'),
        'expected_revision' => i(0),
        'approved_schedules' => list_of(T_DICT, null, 100),
    ]);
}

function DocumentRename(): array
{
    return model(['filename' => s(null, 1000)]);
}

function ExtractedText(): array
{
    return model(['text' => s(1, 12000, '\S'), 'truncated' => opt(T_BOOL, false)]);
}

function HandwritingCrop(): array
{
    return model(['left' => i(0, 100), 'top' => i(0, 100), 'right' => i(0, 100), 'bottom' => i(0, 100)],
        fn($c) => ($c['right'] - $c['left'] < 10 || $c['bottom'] - $c['top'] < 10)
            ? 'Select at least 10% of the photo in each direction.' : null);
}

function DoseLogRequest(): array
{
    return model([
        'prescription_id' => s(1, 64, '\S'),
        'label' => s(1, 160, '\S'),
        'slot' => enum(['morning', 'noon', 'evening', 'night', 'daily', 'as_needed', 'other']),
        'status' => enum(['taken', 'missed', 'skipped']),
        'day' => nullable(T_DATE),
    ]);
}

function SupplyUpdateRequest(): array
{
    return model([
        'prescription_id' => s(1, 64, '\S'),
        'label' => s(1, 160, '\S'),
        'remaining_units' => i(0, 10000),
        'refill_threshold' => opt(i(0, 1000), 5),
        'unit_label' => opt(s(1, 40, '\S'), 'doses'),
    ]);
}

function supply_fields(): array
{
    return ['doses_on_hand' => nullable(i(0, 10000)), 'refill_at' => opt(i(0, 10000), 3)];
}

function Supply(): array
{
    return model(supply_fields());
}

function daily_schedule_fields(): array
{
    return ['times' => list_of(T_CLOCK, 1, 8), 'starts_on' => T_DATE, 'ends_on' => T_DATE, 'verified_times' => T_TRUE];
}

function check_daily_schedule(array $data): ?string
{
    if (count(array_unique($data['times'])) !== count($data['times'])) {
        return 'Use a different time for each dose.';
    }
    $days = days_between($data['starts_on'], $data['ends_on']);
    if ($days < 0 || $days > 365) {
        return 'Choose an end date on or after the start date, within one year.';
    }
    return null;
}

function ScheduleForm(): array
{
    return model(supply_fields() + daily_schedule_fields() + [
        'report_id' => s(),
        'line_index' => i(0, null, 100),
        'source_version' => s(null, null, '^[a-f0-9]{64}$'),
        'follow_meals' => opt(T_BOOL, false),
    ], check_daily_schedule(...));
}

function ManualSchedule(): array
{
    return model(daily_schedule_fields() + [
        'submission_id' => s(null, null, '^[a-f0-9-]{36}$'),
        'label' => s(1, 160, '\S'),
        'dosage' => s(1, 120, '\S'),
        'meal_instruction' => opt(s(null, 250), ''),
    ], check_daily_schedule(...));
}

function DoseLog(): array
{
    return model(['on' => T_DATE, 'at' => T_CLOCK, 'status' => enum(['taken', 'missed', 'skipped'])]);
}

function SnoozeDose(): array
{
    return model(['on' => T_DATE, 'at' => T_CLOCK]);
}

function Member(): array
{
    return model([
        'name' => s(1, 120),
        'relationship' => opt(s(null, 60), ''),
        'date_of_birth' => nullable(T_DATE),
        'gender' => opt(s(null, 60), ''),
        'simple_mode' => nullable(T_BOOL),
        'caregiver_phone' => nullable(s(null, 24, '^(?:\+?[0-9][0-9 -]{5,22}[0-9])?$')),
    ]);
}

function ProfileShare(): array
{
    return model(['account_id' => s(null, null, '^[a-fA-F0-9]{24}$')]);
}

const PUSH_HOSTS = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com',
    'push.services.mozilla.com'];

function PushSubscription(): array
{
    $endpoint = s(null, 2048);
    return model([
        'endpoint' => $endpoint,
        'keys' => model([
            'auth' => s(null, null, '^[A-Za-z0-9_-]{22,24}={0,2}$'),
            'p256dh' => s(null, null, '^[A-Za-z0-9_-]{86,88}={0,2}$'),
        ]),
    ], fn($data) => push_endpoint_ok($data['endpoint']) ? null : 'This browser push provider is unsupported.');
}

function push_endpoint_ok(string $value): bool
{
    $parts = parse_url($value);
    if ($parts === false || preg_match('~\s~u', $value)) {
        return false;
    }
    return ($parts['scheme'] ?? '') === 'https'
        && in_array(strtolower($parts['host'] ?? ''), PUSH_HOSTS, true)
        && !isset($parts['user']) && !isset($parts['pass']) && !isset($parts['fragment'])
        && in_array($parts['port'] ?? null, [null, 443], true)
        && str_starts_with($parts['path'] ?? '', '/');
}

function PushDoseAction(): array
{
    return model(['token' => s(1, 2048), 'action' => enum(['taken', 'skipped', 'snooze'])]);
}
