<?php
declare(strict_types=1);

namespace Somoy;

const SLOT_LABELS = [
    'morning' => ['bn' => 'সকাল', 'en' => 'Morning'],
    'noon' => ['bn' => 'দুপুর', 'en' => 'Noon'],
    'evening' => ['bn' => 'বিকাল / সন্ধ্যা', 'en' => 'Evening'],
    'night' => ['bn' => 'রাত', 'en' => 'Night'],
    'daily' => ['bn' => 'প্রতিদিন (নির্ধারিত সময়ে)', 'en' => 'Once daily'],
    'as_needed' => ['bn' => 'প্রয়োজনে', 'en' => 'As needed'],
    'other' => ['bn' => 'প্রেসক্রিপশনের নির্দেশ অনুযায়ী', 'en' => 'As prescribed'],
];

const MEAL_LABELS = [
    'before_meal' => ['bn' => 'খাবার আগে', 'en' => 'Before meal'],
    'after_meal' => ['bn' => 'খাবার পর', 'en' => 'After meal'],
    'with_meal' => ['bn' => 'খাবারের সাথে', 'en' => 'With meal'],
];

const PATTERN_SLOTS = [3 => ['morning', 'noon', 'night'], 4 => ['morning', 'noon', 'evening', 'night']];

function DOSE_PATTERN_RE(): string
{
    $part = '(?:\d(?:\.\d)?|\d/[2-4]|½|¼|¾)';
    $sep = '[+\-–—‐−]';
    // A number followed by one of these is a course length ("1+0+1 - 7 days"), never a further dose.
    $course = '\s*(?:days?|d|weeks?|wks?|w|months?|mths?|mo|দিন|সপ্তাহ|মাস)(?![a-z])';
    return rx("(?<![\\d/.+\\-])($part)\\s*($sep)\\s*($part)\\s*\\2\\s*($part)(?:\\s*\\2\\s*($part)(?![\\d/.]|$course))?"
        . "(?![\\d/.]|\\s*$sep\\s*(?!\\d+(?:\\.\\d+)?$course)\\d)", 'i');
}

/** A positional dose such as 1+0+1 (morning, noon, night) or 1+1+1+1, or null. */
function parse_dose_pattern(?string $text): ?array
{
    $matches = re_all(DOSE_PATTERN_RE(), bangla_digits(nfc($text ?? '')));
    if (count($matches) !== 1) {
        return null;
    }
    $parts = [];
    foreach ([1, 3, 4, 5] as $group) {
        if (isset($matches[0][$group]) && $matches[0][$group][0] !== null) {
            $parts[] = $matches[0][$group][0];
        }
    }
    $amounts = [];
    foreach ($parts as $part) {
        $fraction = fraction(strtr($part, ['½' => '1/2', '¼' => '1/4', '¾' => '3/4']));
        if ($fraction === null) {
            return null;
        }
        $amounts[] = $fraction;
    }
    $values = array_map(fn($f) => $f[0] / $f[1], $amounts);
    if (max($values) > 4 || !array_filter($values, fn($v) => $v > 0)) {
        return null;
    }
    $names = PATTERN_SLOTS[count($amounts)];
    $quantities = [];
    foreach ($amounts as $index => $amount) {
        if ($amount[0] > 0) {
            $quantities[$names[$index]] = amount_text($amount);
        }
    }
    return ['pattern' => implode('+', array_map(amount_text(...), $amounts)), 'quantities' => $quantities];
}

/** Fraction("1.5") / Fraction("1/2") as a reduced [numerator, denominator]. */
function fraction(string $text): ?array
{
    if (preg_match('~^(\d+)/(\d+)$~', $text, $m)) {
        [$num, $den] = [(int)$m[1], (int)$m[2]];
        if ($den === 0) {
            return null;
        }
    } elseif (preg_match('~^(\d+)(?:\.(\d+))?$~', $text, $m)) {
        $decimals = $m[2] ?? '';
        $den = 10 ** strlen($decimals);
        $num = (int)$m[1] * $den + (int)($decimals ?: '0');
    } else {
        return null;
    }
    $gcd = gcd($num, $den);
    return [intdiv($num, $gcd), intdiv($den, $gcd)];
}

function gcd(int $a, int $b): int
{
    while ($b) {
        [$a, $b] = [$b, $a % $b];
    }
    return max(1, $a);
}

/** Halves below one as 1/2 but 1.5 as a decimal, so the text parses back to the same pattern. */
function amount_text(array $amount): string
{
    [$num, $den] = $amount;
    if ($den === 1) {
        return (string)$num;
    }
    if ($num < $den) {
        return "$num/$den";
    }
    if (10 % $den === 0) {
        return (string)($num / $den);
    }
    return "$num/$den";
}

function scheduled_quantities(string $text): array
{
    return parse_dose_pattern($text)['quantities'] ?? [];
}

function dose_pattern_text(string $text): string
{
    return parse_dose_pattern($text)['pattern'] ?? '';
}

function extract_slots(string $text): array
{
    $text = nfc($text);
    if (re_found(DOSE_PATTERN_RE(), bangla_digits($text))) {
        return array_keys(scheduled_quantities($text));
    }
    $slots = [];
    $add = function (string $slot) use (&$slots) {
        if (!in_array($slot, $slots, true)) {
            $slots[] = $slot;
        }
    };
    $lowered = casefold($text);
    if (re_found(rx('\b(?:qds|qid|4\s*times)\b|দিনে\s*[৪4]\s*বার'), $lowered)) {
        array_map($add, ['morning', 'noon', 'evening', 'night']);
    } elseif (re_found(rx('\b(?:tds|tid|thrice\s+daily|3\s*times)\b|দিনে\s*[৩3]\s*বার'), $lowered)) {
        array_map($add, ['morning', 'noon', 'night']);
    } elseif (re_found(rx('\b(?:bd|bid|twice\s+daily|2\s*times)\b|দিনে\s*[২2]\s*বার'), $lowered)) {
        array_map($add, ['morning', 'night']);
    }
    if (re_found(rx('\b(?:morning|breakfast)\b|সকালে'), $lowered)) {
        $add('morning');
    }
    if (re_found(rx('\b(?:noon|midday|lunch)\b|দুপুরে'), $lowered)) {
        $add('noon');
    }
    if (re_found(rx('\bevening\b|বিকালে|সন্ধ্যায়|সন্ধায়'), $lowered)) {
        $add('evening');
    }
    if (re_found(rx('\b(?:hs|bedtime|night|dinner)\b|রাতে|ঘুমানোর\s*আগে'), $lowered)) {
        $add('night');
    }
    if (re_found(rx('\b(?:sos|prn|as\s+needed|when\s+needed)\b|প্রয়োজনে|প্রয়োজনে'), $lowered)) {
        $add('as_needed');
    }
    if (!$slots && re_found(rx('\b(?:od|once\s+daily|daily)\b|প্রতিদিন'), $lowered)) {
        $add('daily');
    }
    return $slots;
}

function extract_meal_instruction(string $text): ?string
{
    $lowered = casefold(nfc($text));
    if (re_found(rx('\b(?:before\s+(?:meal|meals|food|breakfast|lunch|dinner)|empty\s+stomach|ac)\b|'
        . '(?:খাবার(?:ের)?|খাওয়ার|খাওয়ার)\s*(?:\d+\s*(?:মিনিট|ঘণ্টা|ঘন্টা)\s*)?আগে|খালি\s*পেটে'), $lowered)) {
        return 'before_meal';
    }
    if (re_found(rx('\b(?:after\s+(?:meal|meals|food|breakfast|lunch|dinner)|pc)\b|'
        . '(?:খাবার(?:ের)?|খাওয়ার|খাওয়ার)\s*(?:\d+\s*(?:মিনিট|ঘণ্টা|ঘন্টা)\s*)?পর(?:ে)?|ভরা\s*পেটে'), $lowered)) {
        return 'after_meal';
    }
    if (re_found(rx('\b(?:with\s+(?:meals?|food|breakfast|lunch|dinner)|during\s+meals?)\b|খাবার(?:ের)?\s*(?:সাথে|সঙ্গে)'), $lowered)) {
        return 'with_meal';
    }
    return null;
}

function extract_duration(string $text): ?string
{
    $m = re_match(rx('(?:for\s+)?([0-9০-৯]+\s*(?:days?|weeks?|months?|দিন|সপ্তাহ|মাস)|চলবে|continue)', 'i'), nfc($text));
    return $m ? strip($m[1][0]) : null;
}

/** Structure a confirmed prescription row without altering confirmed text. */
function analyze_prescription_line(array $line): array
{
    $parts = array_filter([$line['detail'] ?? '', $line['dosage'] ?? '', $line['value'] ?? ''], fn($p) => t($p));
    $combined = strip(implode(' ', array_map('strval', $parts)));
    $slots = extract_slots($combined);
    $meal = extract_meal_instruction((string)(t($line['meal_instruction'] ?? null) ? $line['meal_instruction'] : ''))
        ?? extract_meal_instruction($combined);
    $durationSource = t($line['duration'] ?? null) ? $line['duration'] : ($line['detail'] ?? '');
    $duration = extract_duration((string)$durationSource);

    $en = array_map(fn($slot) => SLOT_LABELS[$slot]['en'], $slots);
    $bn = array_map(fn($slot) => SLOT_LABELS[$slot]['bn'], $slots);
    if ($meal) {
        $en[] = MEAL_LABELS[$meal]['en'];
        $bn[] = MEAL_LABELS[$meal]['bn'];
    }
    if ($duration) {
        $en[] = $duration;
        $bn[] = $duration;
    }
    if ($en) {
        $summaryEn = 'Confirmed schedule: ' . implode(' · ', $en);
        $summaryBn = 'নিশ্চিতকৃত সময়সূচি: ' . implode(' · ', $bn);
    } else {
        $summaryEn = 'Confirmed as written. Follow the exact timing on your original prescription.';
        $summaryBn = 'আপনার নিশ্চিত করা তথ্য অনুযায়ী দেখানো হচ্ছে। মূল প্রেসক্রিপশনের সময়সূচি অনুসরণ করুন।';
    }
    return array_merge($line, [
        'slots' => $slots,
        'quantities' => scheduled_quantities($combined),
        'meal_instruction' => $meal,
        'duration' => $duration,
        'summary' => ['bn' => $summaryBn, 'en' => $summaryEn],
    ]);
}

/** Daily schedule groups built strictly from confirmed prescription records. */
function build_medicine_schedule(array $records): array
{
    $confirmed = array_values(array_filter($records,
        fn($r) => ($r['kind'] ?? null) === 'prescription' && review_status($r) === CONFIRMED));
    usort($confirmed, fn($a, $b) => strcmp((string)($b['review']['recorded_on'] ?? ''), (string)($a['review']['recorded_on'] ?? '')));

    $order = ['morning', 'noon', 'evening', 'night', 'daily', 'as_needed', 'other'];
    $grouped = array_fill_keys($order, []);
    $prescriptions = [];
    foreach ($confirmed as $record) {
        $review = $record['review'];
        $lines = array_map(analyze_prescription_line(...), $review['lines']);
        $id = (string)$record['_id'];
        $prescriptions[] = ['id' => $id, 'filename' => $record['filename'], 'recorded_on' => (string)$review['recorded_on'],
            'lines' => $lines];
        foreach ($lines as $line) {
            foreach ($line['slots'] ?: ['other'] as $slot) {
                $grouped[$slot][] = [
                    'prescription_id' => $id, 'filename' => $record['filename'],
                    'recorded_on' => (string)$review['recorded_on'], 'label' => $line['label'], 'value' => $line['value'],
                    'detail' => $line['detail'] ?? '', 'meal_instruction' => $line['meal_instruction'],
                    'duration' => $line['duration'],
                ];
            }
        }
    }
    $schedule = [];
    foreach ($order as $slot) {
        if ($grouped[$slot]) {
            $schedule[] = ['slot' => $slot, 'title' => SLOT_LABELS[$slot], 'items' => $grouped[$slot]];
        }
    }
    return ['schedule' => $schedule, 'prescriptions' => $prescriptions];
}
