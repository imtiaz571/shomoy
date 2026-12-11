<?php
declare(strict_types=1);

namespace Somoy;

// ---------------------------------------------------------------------------------------------
// Prescription OCR text → suggested rows (literal text only, never derived directions)
// ---------------------------------------------------------------------------------------------

const RX_QUANTITY = '(?:\d{1,2}(?:[./]\d{1,2})?|½)';

function rx_parser_patterns(): array
{
    static $p;
    return $p ??= [
        'dose' => rx('(?:^|(?<=[\s(/]))\d+(?:[./]\d+)?\s*(?P<unit>mcg|[µμ]g|mg|g|ml|iu|units?|tablets?|tabs?|capsules?|caps?|drops?|'
            . 'মি\.?গ্রা\.?|মিলিগ্রাম|মিলি|ট্যাবলেট|ক্যাপসুল|ফোঁটা)(?!\w)', 'i'),
        'timing' => rx('(?<![\w./+])(?:' . RX_QUANTITY . '(?:\s*[+–-]\s*' . RX_QUANTITY . '){2,3}(?![./+])|(?:once|twice|three times|\d+ times)\s+(?:a day|daily)|'
            . '(?:every|each)\s+(?:morning|evening|night|\d+ hours?)|morning|noon|afternoon|evening|'
            . 'at bedtime|as needed|daily|সকাল(?:ে)?|দুপুর(?:ে)?|সন্ধ্যা(?:য়)?|রাত(?:ে)?)(?!\w)', 'i'),
        'meal' => rx('(?<!\w)(?:(?:\d+\s*(?:mins?|minutes?|hours?)\s+)?(?:before|after|with)\s+(?:a\s+)?(?:food|meals?|breakfast|lunch|dinner)|'
            . 'on an empty stomach|(?:খাবার(?:ের)?|খাওয়ার)\s+(?:\d+\s*(?:মিনিট|ঘণ্টা)\s+)?(?:আগে|পরে|সাথে|সঙ্গে)|খালি পেটে)(?!\w)', 'i'),
        'label' => rx('^(?:medicine|drug|ওষুধ)\s*:\s*', 'i'),
        'form' => rx('^(?:tab(?:let)?s?|cap(?:sule)?s?|susp(?:ension)?|syr(?:up)?|syp|inj(?:ection)?|drops?|'
            . 'ট্যাবলেট|ক্যাপসুল|সাসপেনশন|সিরাপ|ইনজেকশন|ড্রপ)\b\.?\s*', 'i'),
        'strength' => rx('\(\s*\d'),
        'numbering' => rx('^\d+[.)]\s+'),
        'bullet' => rx('^[-–—•]\s+'),
        'prefix' => rx('^\(?\s*'),
        'metadata' => rx('^(?:patient|doctor|clinic|hospital|date|age|weight|diagnosis|advice|signature)\b', 'i'),
        'duration' => rx('\b(?:for\s+)?\d{1,3}\s*(?:days?|weeks?|months?|দিন|সপ্তাহ|মাস)(?!\w)', 'i'),
    ];
}

function suggested_prescription_rows(string $text): array
{
    $p = rx_parser_patterns();
    $rows = [];
    $previous = null;   // index into $rows of the row that may take a continuation line
    foreach (splitlines(nfc($text)) as $rawLine) {
        $line = preg_replace($p['bullet'], '', preg_replace($p['numbering'], '', strip($rawLine), 1), 1);
        if ($line === '' || re_found($p['metadata'], $line)) {
            $previous = null;
            continue;
        }
        $label = re_match($p['label'], $line);
        if ($label) {
            $line = substr($line, $label[0][1] + strlen($label[0][0]));
        }
        $form = re_match($p['form'], $line);
        $doses = re_all($p['dose'], $line);
        $dose = $doses[0] ?? null;
        $start = $dose ? $dose[0][1] + strlen($dose[0][0]) : 0;
        $timing = re_match($p['timing'], $line, $start);
        $meal = re_match($p['meal'], $line, $start);
        $duration = re_match($p['duration'], $line, $start);
        $prefix = re_match($p['prefix'], $line);
        $continuation = $prefix[0][1] + strlen($prefix[0][0]);
        if ($previous !== null && !$label && !$form && !$dose && (
            ($timing && $timing[0][1] === $continuation) || ($meal && $meal[0][1] === $continuation)
            || ($duration && $duration[0][1] === $continuation))) {
            $row = &$rows[$previous];
            if ($timing && $row['detail'] === '') {
                $row['detail'] = $timing[0][0];
            }
            if ($meal && $row['meal_instruction'] === '') {
                $row['meal_instruction'] = $meal[0][0];
            }
            if ($duration && !t($row['duration'] ?? null)) {
                $row['duration'] = $duration[0][0];
            }
            unset($row);
            continue;
        }
        $previous = null;
        if (!($label || $form || $dose || $timing)) {
            continue;
        }

        $markers = [];
        foreach ([$dose, $timing, $meal, $duration] as $marker) {
            if ($marker) {
                $markers[] = $marker[0][1];
            }
        }
        $name = substr($line, 0, $markers ? min($markers) : strlen($line));
        if ($strength = re_match($p['strength'], $name)) {
            $name = substr($name, 0, $strength[0][1]);
        }
        $brand = $form ? substr($name, strlen($form[0][0])) : $name;
        $name = strip($name, " \t:|,;–—-(");
        if (!re_found('~\p{L}~u', $brand) || clen($name) > 160) {
            continue;
        }
        // Keep adjacent timing words together, but leave unrelated tail text in the raw draft.
        $timingText = '';
        if ($timing) {
            $timingStart = $timing[0][1];
            $later = array_filter($markers, fn($position) => $position > $timingStart);
            $end = $later ? min($later) : strlen($line);
            $candidates = re_all($p['timing'], substr($line, 0, $end), $timingStart);
            $lastEnd = $timingStart + strlen($timing[0][0]);
            foreach (array_slice($candidates, 1) as $candidate) {
                $gap = substr($line, $lastEnd, $candidate[0][1] - $lastEnd);
                if (!re_found(rx('\A(?:[\s,/+&-]*|\s+and\s+)\z', 'i'), $gap)) {
                    break;
                }
                $lastEnd = $candidate[0][1] + strlen($candidate[0][0]);
            }
            $timingText = substr($line, $timingStart, $lastEnd - $timingStart);
        }
        $doseText = $dose ? $dose[0][0] : '';
        if (count($doses) > 1) {
            $chained = true;
            for ($k = 0; $k + 1 < count($doses); $k++) {
                [$first, $second] = [$doses[$k], $doses[$k + 1]];
                $firstEnd = $first[0][1] + strlen($first[0][0]);
                if (casefold($first['unit'][0]) === casefold($second['unit'][0])
                    || !re_found(rx('\A[\s,:;|/-]*(?:take\s+)?\z', 'i'), substr($line, $firstEnd, $second[0][1] - $firstEnd))) {
                    $chained = false;
                    break;
                }
            }
            $last = end($doses);
            $doseText = $chained ? substr($line, $dose[0][1], $last[0][1] + strlen($last[0][0]) - $dose[0][1]) : '';
        }
        $row = [
            'label' => $name, 'value' => clen($doseText) <= 250 ? $doseText : '',
            'detail' => clen($timingText) <= 250 ? $timingText : '',
            'meal_instruction' => $meal ? $meal[0][0] : '',
        ];
        if ($duration) {
            $row['duration'] = $duration[0][0];
        }
        $rows[] = $row;
        $previous = count($rows) - 1;
        if (count($rows) === 100) {
            break;
        }
    }
    return $rows;
}

// ---------------------------------------------------------------------------------------------
// Lab report OCR text → suggested rows, only for recognisable layouts
// ---------------------------------------------------------------------------------------------

function suggested_report_rows(string $text): array
{
    $divider = '(?:\s*[|:]\s*|\s+)';
    $printedRange = '(?:' . NUMBER . RANGE_SEPARATOR . NUMBER . '|(?:' . LIMIT_OPERATOR . ')\s*' . NUMBER . ')(?:\s+' . UNIT . ')?';
    $flag = '(?:\([HL]\)|\[[HL]\]|[HL↑↓])';
    $withRange = rx('\A(?P<label>[^\W\d_][^:|]*?)' . $divider
        . '(?P<value>' . NUMBER . '(?:\s+' . UNIT . ')?)(?:' . $divider . $flag . ')?' . $divider
        . '(?P<detail>' . $printedRange . ')\z', 'i');
    $valueOnly = rx('\A' . NUMBER . '(?:\s+' . UNIT . ')?\z');
    $rows = [];
    foreach (splitlines(nfc($text)) as $line) {
        $line = strip($line);
        if (preg_match($withRange, $line, $m)) {
            $row = ['label' => $m['label'], 'value' => $m['value'], 'detail' => $m['detail']];
        } else {
            $columns = preg_split(rx('\t+| {2,}|\s*\|\s*'), $line);
            if (count($columns) !== 2 || $columns[0] === '' || !is_alpha_char($columns[0])) {
                continue;
            }
            if (!re_found($valueOnly, $columns[1])) {
                continue;
            }
            $row = ['label' => $columns[0], 'value' => $columns[1], 'detail' => ''];
        }
        if (in_array(casefold(strip($row['label'])), ['age', 'patient age', 'patient id', 'report id', 'sample id', 'date'], true)) {
            continue;
        }
        if (clen($row['label']) <= 160 && clen($row['value']) <= 250 && clen($row['detail']) <= 250) {
            $rows[] = $row;
        }
        if (count($rows) === 100) {
            break;
        }
    }
    return $rows;
}
