<?php
declare(strict_types=1);

namespace Somoy;

// ---------------------------------------------------------------------------------------------
// Confirmation gate
// ---------------------------------------------------------------------------------------------

const PENDING_REVIEW = 'pending_review';
const EXTRACTED = 'extracted';
const CONFIRMED = 'confirmed';

/** Recognize records reviewed before the explicit status field was added. */
function review_status(array $record): string
{
    $review = $record['review'] ?? null;
    $hasReview = is_array($review) && t($review['recorded_on'] ?? null) && t($review['lines'] ?? null);
    $status = array_key_exists('status', $record) ? $record['status'] : ($hasReview ? CONFIRMED : PENDING_REVIEW);
    if ($status === CONFIRMED && $hasReview) {
        return CONFIRMED;
    }
    return $status === EXTRACTED ? EXTRACTED : PENDING_REVIEW;
}

// ---------------------------------------------------------------------------------------------
// Range checker: compare a result with the range printed on its own report
// ---------------------------------------------------------------------------------------------

const NUMBER = '[+\-−]?(?:\d+(?:\.\d+)?|\.\d+)';
const UNIT = '(?:[A-Za-zµμ%°][A-Za-zµμ%°/·²³\d^]*|(?:[x×]\s*)?10\^\d+/[A-Za-zµμ]+)';
const RANGE_SEPARATOR = '(?:\s*[-–—−]\s*|\s+to\s+)';
const LIMIT_OPERATOR = '[<>]=?|[≤≥]';

function decimal(string $number): float
{
    return (float)str_replace('−', '-', $number);
}

function same_unit(?string $readingUnit, ?string $rangeUnit): bool
{
    if ($rangeUnit === null || $rangeUnit === '') {
        return true;
    }
    return $readingUnit !== null && $readingUnit !== ''
        && str_replace('μ', 'µ', $readingUnit) === str_replace('μ', 'µ', $rangeUnit);
}

function printed_range_status(string $result, string $printedRange): ?string
{
    $reading = re_match(rx('\A(' . NUMBER . ')(?:\s+(' . UNIT . '))?\z'), strip($result));
    if (!$reading) {
        return null;
    }
    $value = decimal($reading[1][0]);
    $resultUnit = $reading[2][0] ?? null;
    $printedRange = strip($printedRange);
    if ($limit = re_match(rx('\A(' . LIMIT_OPERATOR . ')\s*(' . NUMBER . ')(?:\s+(' . UNIT . '))?\z'), $printedRange)) {
        [$operator, $threshold, $rangeUnit] = [$limit[1][0], $limit[2][0], $limit[3][0] ?? null];
        if (!same_unit($resultUnit, $rangeUnit)) {
            return null;
        }
        $boundary = decimal($threshold);
        if (in_array($operator, ['<', '<=', '≤'], true)) {
            return ($value > $boundary || ($operator === '<' && $value == $boundary)) ? 'above' : 'within';
        }
        return ($value < $boundary || ($operator === '>' && $value == $boundary)) ? 'below' : 'within';
    }
    $interval = re_match(rx('\A(' . NUMBER . ')' . RANGE_SEPARATOR . '(' . NUMBER . ')(?:\s+(' . UNIT . '))?\z', 'i'), $printedRange);
    if (!$interval) {
        return null;
    }
    if (!same_unit($resultUnit, $interval[3][0] ?? null)) {
        return null;
    }
    [$lower, $upper] = [decimal($interval[1][0]), decimal($interval[2][0])];
    if ($lower > $upper) {
        return null;
    }
    if ($value < $lower) {
        return 'below';
    }
    return $value > $upper ? 'above' : 'within';
}

// ---------------------------------------------------------------------------------------------
// AI guardrails
// ---------------------------------------------------------------------------------------------

function CARE_REQUEST(): string
{
    return rx(
        '\b(?:diagnos\w*|should i (?:take|stop|start|skip)|can i (?:take|stop|start|skip)|'
        . 'do i have|might i have|does this mean i have|am i diabetic|'
        . '(?:increase|decrease|change|adjust|double|reduce) (?:my |the )?dose|'
        . 'what (?:medicine|dose) should|which medicine should|recommend (?:a |an )?(?:dose|medicine))\b'
        . '|রোগ নির্ণ[য়য়]|কি আমার .* হয়েছে|আমার কি .* হয়েছে|ওষুধ .*খাব কি|ওষুধ .*বন্ধ করব|ডোজ.*(?:বাড়াব|কমাব|বদলাব|পরিবর্তন)',
        'i',
    );
}
