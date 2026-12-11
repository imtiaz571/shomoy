<?php
declare(strict_types=1);

namespace Somoy;

const MEDLINE = 'https://medlineplus.gov/lab-tests/';
const CBC = MEDLINE . 'complete-blood-count-cbc/';
const LIPIDS = MEDLINE . 'cholesterol-levels/';

/** [aliases, bn, en, source] */
const TERMS = [
    [['hemoglobin', 'haemoglobin', 'hgb', 'hb', 'হিমোগ্লোবিন'],
        'রক্তে হিমোগ্লোবিনের পরিমাণ মাপে। হিমোগ্লোবিন শরীরে অক্সিজেন পৌঁছে দেয়।',
        'Measures the amount of hemoglobin, the protein that carries oxygen in red blood cells.', CBC],
    [['white blood cell count', 'white blood cells', 'wbc', 'wbc count', 'total wbc count', 'total leucocyte count', 'tlc'],
        'রক্তে শ্বেত রক্তকণিকার সংখ্যা মাপে। এই কোষগুলো সংক্রমণের বিরুদ্ধে লড়তে সাহায্য করে।',
        'Counts white blood cells, which help fight infection.', CBC],
    [['red blood cell count', 'red blood cells', 'rbc', 'rbc count', 'total rbc count'],
        'রক্তে লাল রক্তকণিকার সংখ্যা মাপে। এই কোষগুলো অক্সিজেন বহন করে।',
        'Counts red blood cells, which carry oxygen.', CBC],
    [['platelets', 'platelet count', 'plt', 'প্লেটলেট'],
        'রক্তে প্লেটলেটের সংখ্যা মাপে। প্লেটলেট রক্ত জমাট বাঁধতে সাহায্য করে।',
        'Counts platelets, which help blood clot.', CBC],
    [['hematocrit', 'haematocrit', 'hct', 'pcv', 'packed cell volume'],
        'রক্তের কতটা অংশ লাল রক্তকণিকা দিয়ে তৈরি, তা মাপে।',
        'Measures the share of your blood made up of red blood cells.', CBC],
    [['mcv', 'mean corpuscular volume'],
        'লাল রক্তকণিকার গড় আকার মাপে।',
        'Measures the average size of red blood cells.', CBC],
    [['glucose', 'blood glucose', 'fasting blood glucose', 'fasting blood sugar', 'fbs', 'fpg',
        'random blood glucose', 'random blood sugar', 'rbs', 'গ্লুকোজ', 'রক্তে গ্লুকোজ'],
        'রক্তে গ্লুকোজ নামে এক ধরনের চিনির পরিমাণ মাপে।',
        'Measures glucose, a type of sugar in the blood.', MEDLINE . 'blood-glucose-test/'],
    [['hba1c', 'a1c', 'hemoglobin a1c', 'haemoglobin a1c'],
        'গত দুই থেকে তিন মাসে রক্তে চিনির গড় মাত্রা কেমন ছিল, তার ধারণা দেয়।',
        'Shows your average blood sugar over roughly the past two to three months.',
        MEDLINE . 'hemoglobin-a1c-hba1c-test/'],
    [['creatinine', 'serum creatinine', 'blood creatinine', 'ক্রিয়েটিনিন'],
        'রক্তে ক্রিয়েটিনিন নামের বর্জ্য পদার্থের পরিমাণ মাপে। কিডনি রক্ত থেকে এটি সরায়।',
        'Measures creatinine, a waste product the kidneys remove from the blood.', MEDLINE . 'creatinine-test/'],
    [['alt', 'sgpt', 'alt (sgpt)', 'alanine aminotransferase'],
        'রক্তে ALT নামে একটি এনজাইমের পরিমাণ মাপে। এটি মূলত লিভারের কোষে থাকে।',
        'Measures ALT, an enzyme found mostly in liver cells.', MEDLINE . 'alt-blood-test/'],
    [['cholesterol', 'total cholesterol', 'serum cholesterol'],
        'রক্তে মোট কোলেস্টেরলের পরিমাণ মাপে। কোলেস্টেরল এক ধরনের মোমের মতো পদার্থ।',
        'Measures the total amount of cholesterol in your blood.', LIPIDS],
    [['ldl', 'ldl cholesterol', 'ldl-c', 'ldl (calculated)'],
        'রক্তে LDL কণার সঙ্গে থাকা কোলেস্টেরলের পরিমাণ জানায়।',
        'Shows the amount of cholesterol carried by LDL particles.', LIPIDS],
    [['hdl', 'hdl cholesterol', 'hdl-c'],
        'রক্তে HDL কণার সঙ্গে থাকা কোলেস্টেরলের পরিমাণ জানায়।',
        'Shows the amount of cholesterol carried by HDL particles.', LIPIDS],
    [['triglyceride', 'triglycerides', 'serum triglycerides', 'tg'],
        'রক্তে ট্রাইগ্লিসারাইড নামে এক ধরনের চর্বির পরিমাণ মাপে।',
        'Measures triglycerides, a type of fat in the blood.', LIPIDS],
];

const COMPARISONS = [
    'above' => ['ফলটি রিপোর্টে দেওয়া ঊর্ধ্বসীমার বাইরে।', 'This result is outside the report’s upper limit.'],
    'below' => ['ফলটি রিপোর্টে দেওয়া নিম্নসীমার বাইরে।', 'This result is outside the report’s lower limit.'],
    'within' => ['ফলটি রিপোর্টে দেওয়া সীমার মধ্যে আছে।', 'This result is within the limits printed on the report.'],
    'missing' => ['এই ফলের জন্য রিপোর্টের কোনো সীমা লেখা হয়নি।', 'No printed range was entered for this result.'],
    'unclassified' => ['লেখা ফল ও সীমা থেকে নির্ভরযোগ্যভাবে তুলনা করা যায়নি।', 'The entered result and range could not be compared reliably.'],
];

/** Labels compared the way people write them: NFKC, case-folded, spaces squashed. */
function comparable_label(string $label): string
{
    return squash(trim(casefold(nfkc($label)), ' .:'));
}

/** The TERMS aliases for a label, normalised like comparable_label. */
function term_for(string $label): ?array
{
    foreach (TERMS as $term) {
        foreach ($term[0] as $alias) {
            if (nfkc($alias) === $label) {
                return $term;
            }
        }
    }
    return null;
}

function analyze_line(array $line): array
{
    $term = term_for(comparable_label($line['label']));
    $description = $term ? ['bn' => $term[1], 'en' => $term[2], 'source' => $term[3]] : null;
    $detail = (string)($line['detail'] ?? '');
    $status = printed_range_status((string)($line['value'] ?? ''), $detail);
    [$bn, $en] = COMPARISONS[$status ?? (strip($detail) !== '' ? 'unclassified' : 'missing')];
    return array_merge($line, ['range_status' => $status, 'comparison' => ['bn' => $bn, 'en' => $en],
        'description' => $description]);
}

// ---------------------------------------------------------------------------------------------
// Timeline: confirmed documents and comparable readings over time
// ---------------------------------------------------------------------------------------------

const MEASUREMENT_ALIASES = [
    'fasting blood glucose' => ['fasting blood sugar', 'fasting plasma glucose', 'fbs', 'fpg'],
    'random blood glucose' => ['random blood sugar', 'random plasma glucose', 'rbs', 'rpg'],
    'hba1c' => ['a1c', 'hemoglobin a1c', 'haemoglobin a1c'],
    'hemoglobin' => ['haemoglobin', 'hb', 'hgb', 'হিমোগ্লোবিন'],
];

function measurement(array $line): ?array
{
    static $canonical;
    if ($canonical === null) {
        foreach (MEASUREMENT_ALIASES as $name => $aliases) {
            foreach ($aliases as $alias) {
                $canonical[nfkc($alias)] = $name;
            }
        }
    }
    $label = comparable_label($line['label']);
    $match = re_match(rx('\A(' . NUMBER . ')(?:\s*(' . UNIT . '))?\z'), strip((string)($line['value'] ?? '')));
    if ($label === '' || !$match) {
        return null;
    }
    $unit = $match[2][0] ?? null;
    // Unknown units cannot establish whether two readings are comparable.
    if (($unit === null || $unit === '') && !in_array($label, ['ph', 'inr'], true)) {
        return null;
    }
    $value = decimal($match[1][0]);
    if (!is_finite($value)) {
        return null;
    }
    return [$canonical[$label] ?? $label, str_replace('μ', 'µ', $unit ?? ''), $value];
}

function build_timeline(array $records): array
{
    $documents = [];
    $groups = [];
    foreach ($records as $record) {
        if (review_status($record) !== CONFIRMED) {
            continue;
        }
        $review = $record['review'];
        $recordedOn = $review['recorded_on'] ?? null;
        if (!valid_date($recordedOn)) {
            continue;
        }
        $document = ['id' => (string)$record['_id'], 'recorded_on' => $recordedOn,
            'filename' => $record['filename'], 'kind' => $record['kind'] ?? 'report'];
        $documents[] = $document;
        if ($document['kind'] !== 'report') {
            continue;
        }
        foreach ($review['lines'] as $line) {
            $reading = measurement($line);
            if ($reading === null) {
                continue;
            }
            [$label, $unit, $value] = $reading;
            $key = $label . "\0" . $unit;
            $groups[$key] ??= ['label' => $line['label'], 'unit' => $unit, 'points' => []];
            $groups[$key]['points'][] = ['record_id' => $document['id'], 'recorded_on' => $recordedOn,
                'value' => $value, 'result' => $line['value']];
        }
    }
    foreach ($groups as &$group) {
        usort($group['points'], fn($a, $b) => cmp([$a['recorded_on'], $a['record_id']], [$b['recorded_on'], $b['record_id']]));
        $group['date_count'] = count(array_unique(array_column($group['points'], 'recorded_on')));
    }
    unset($group);
    $series = array_values($groups);
    usort($series, fn($a, $b) => cmp([$a['date_count'] < 2, comparable_label($a['label']), $a['unit']],
        [$b['date_count'] < 2, comparable_label($b['label']), $b['unit']]));
    usort($documents, fn($a, $b) => cmp([$b['recorded_on'], $b['id']], [$a['recorded_on'], $a['id']]));
    return ['documents' => $documents, 'series' => $series];
}
