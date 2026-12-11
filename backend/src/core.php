<?php
declare(strict_types=1);

namespace Somoy;

use DateTimeImmutable;
use DateTimeInterface;
use DateTimeZone;
use MongoDB\BSON\ObjectId;

const DOCUMENT_BLOCK_BYTES = 4 * 1024 * 1024;

// ---------------------------------------------------------------------------------------------
// Environment (backend/.env, without overriding variables the host already set)
// ---------------------------------------------------------------------------------------------

function load_env(string $file): void
{
    if (!is_file($file)) {
        return;
    }
    foreach (file($file, FILE_IGNORE_NEW_LINES) ?: [] as $line) {
        $line = trim($line);
        if ($line === '' || $line[0] === '#') {
            continue;
        }
        if (str_starts_with($line, 'export ')) {
            $line = substr($line, 7);
        }
        $eq = strpos($line, '=');
        if ($eq === false) {
            continue;
        }
        $key = trim(substr($line, 0, $eq));
        $value = trim(substr($line, $eq + 1));
        if (strlen($value) >= 2 && ($value[0] === '"' || $value[0] === "'") && str_ends_with($value, $value[0])) {
            $value = substr($value, 1, -1);
        } elseif (($hash = strpos($value, ' #')) !== false) {
            $value = rtrim(substr($value, 0, $hash));
        }
        if ($key !== '' && getenv($key) === false) {
            putenv("$key=$value");
            $_ENV[$key] = $value;
        }
    }
}

function env(string $name, string $default = ''): string
{
    $value = getenv($name);
    if ($value === false) {
        $value = $_ENV[$name] ?? $_SERVER[$name] ?? null;
    }
    return is_string($value) ? $value : $default;
}

// ---------------------------------------------------------------------------------------------
// Python-compatible text helpers
// ---------------------------------------------------------------------------------------------

/** Python truthiness: unlike PHP, the string "0" is true. */
function t(mixed $value): bool
{
    return !($value === null || $value === false || $value === '' || $value === 0 || $value === 0.0 || $value === []);
}

/**
 * A PCRE pattern with Python 3 `re` semantics for str: \w, \d, \s and \b are Unicode-aware.
 * Patterns are NFC-normalised, and so is the text matched against them (see nfc()), so that
 * Bangla letters written precomposed or with a nukta match the same way.
 */
function rx(string $pattern, string $flags = ''): string
{
    static $cache = [];
    return $cache[$pattern . "\0" . $flags] ??= '~(*UCP)' . nfc($pattern) . '~u' . $flags;
}

function nfc(string $text): string
{
    if ($text === '' || !class_exists(\Normalizer::class)) {
        return $text;
    }
    return \Normalizer::normalize($text, \Normalizer::FORM_C) ?: $text;
}

function nfkc(string $text): string
{
    if ($text === '' || !class_exists(\Normalizer::class)) {
        return $text;
    }
    return \Normalizer::normalize($text, \Normalizer::FORM_KC) ?: $text;
}

function casefold(string $text): string
{
    return mb_convert_case($text, MB_CASE_FOLD, 'UTF-8');
}

function clen(string $text): int
{
    return mb_strlen($text, 'UTF-8');
}

/** str.strip(): Unicode whitespace, or the given characters (multibyte-safe). */
function strip(string $text, ?string $chars = null): string
{
    if ($chars === null) {
        return preg_replace('~^[\s\x{1c}-\x{1f}]+|[\s\x{1c}-\x{1f}]+$~u', '', $text) ?? $text;
    }
    $class = '';
    foreach (mb_str_split($chars, 1, 'UTF-8') as $char) {
        $class .= preg_quote($char, '~');
    }
    return preg_replace("~^[$class]+|[$class]+$~u", '', $text) ?? $text;
}

/** str.split() with no separator. */
function split_ws(string $text): array
{
    return preg_split('~[\s\x{1c}-\x{1f}]+~u', $text, -1, PREG_SPLIT_NO_EMPTY) ?: [];
}

function squash(string $text): string
{
    return implode(' ', split_ws($text));
}

/** str.splitlines() */
function splitlines(string $text): array
{
    if ($text === '') {
        return [];
    }
    $lines = preg_split('~\r\n|[\n\r\x0b\x0c\x1c-\x1e\x{85}\x{2028}\x{2029}]~u', $text) ?: [];
    if (end($lines) === '') {
        array_pop($lines);
    }
    return $lines;
}

function bangla_digits(string $text): string
{
    return strtr($text, ['০' => '0', '১' => '1', '২' => '2', '৩' => '3', '৪' => '4',
        '৫' => '5', '৬' => '6', '৭' => '7', '৮' => '8', '৯' => '9']);
}

function is_alpha_char(string $text): bool
{
    return $text !== '' && preg_match('~^\p{L}~u', $text) === 1;
}

/** One preg_match that returns groups (null for groups that did not take part), or null. */
function re_match(string $pattern, string $subject, int $offset = 0): ?array
{
    if (preg_match($pattern, $subject, $m, PREG_OFFSET_CAPTURE | PREG_UNMATCHED_AS_NULL, $offset) !== 1) {
        return null;
    }
    return $m;
}

/** Every match with its offsets (byte offsets), like re.finditer. */
function re_all(string $pattern, string $subject, int $offset = 0): array
{
    preg_match_all($pattern, $subject, $m, PREG_SET_ORDER | PREG_OFFSET_CAPTURE | PREG_UNMATCHED_AS_NULL, $offset);
    return $m;
}

/** Python tuple ordering: strings compare as strings, never as numbers. */
function cmp(array $a, array $b): int
{
    foreach ($a as $index => $left) {
        if (!array_key_exists($index, $b)) {
            return 1;
        }
        $right = $b[$index];
        $order = is_string($left) && is_string($right) ? strcmp($left, $right) <=> 0 : $left <=> $right;
        if ($order !== 0) {
            return $order;
        }
    }
    return count($a) <=> count($b);
}

function re_found(string $pattern, string $subject): bool
{
    return preg_match($pattern, $subject) === 1;
}

/** json.dumps() byte for byte (default separators), for hashes that must match stored values. */
function py_json(mixed $value, bool $ensureAscii = false, bool $sortKeys = false): string
{
    if ($value === null) {
        return 'null';
    }
    if ($value === true) {
        return 'true';
    }
    if ($value === false) {
        return 'false';
    }
    if (is_int($value)) {
        return (string)$value;
    }
    if (is_float($value)) {
        $text = json_encode($value, JSON_PRESERVE_ZERO_FRACTION);
        return $text === false ? 'NaN' : $text;
    }
    if (is_string($value)) {
        $out = '"';
        foreach (mb_str_split($value, 1, 'UTF-8') as $char) {
            $out .= match ($char) {
                '"' => '\\"', '\\' => '\\\\', "\n" => '\\n', "\r" => '\\r', "\t" => '\\t',
                "\x08" => '\\b', "\x0c" => '\\f',
                default => py_json_char($char, $ensureAscii),
            };
        }
        return $out . '"';
    }
    if ($value instanceof \stdClass) {
        $value = (array)$value;
        if ($value === []) {
            return '{}';
        }
    }
    if (is_array($value)) {
        if (array_is_list($value)) {
            return '[' . implode(', ', array_map(fn($item) => py_json($item, $ensureAscii, $sortKeys), $value)) . ']';
        }
        if ($sortKeys) {
            ksort($value, SORT_STRING);
        }
        $parts = [];
        foreach ($value as $key => $item) {
            $parts[] = py_json((string)$key, $ensureAscii, $sortKeys) . ': ' . py_json($item, $ensureAscii, $sortKeys);
        }
        return '{' . implode(', ', $parts) . '}';
    }
    return py_json((string)$value, $ensureAscii, $sortKeys);
}

function py_json_char(string $char, bool $ensureAscii): string
{
    $code = mb_ord($char, 'UTF-8');
    if ($code < 0x20) {
        return sprintf('\\u%04x', $code);
    }
    if (!$ensureAscii || $code < 0x7f) {
        return $char;
    }
    if ($code < 0x10000) {
        return sprintf('\\u%04x', $code);
    }
    $code -= 0x10000;
    return sprintf('\\u%04x\\u%04x', 0xd800 | ($code >> 10), 0xdc00 | ($code & 0x3ff));
}

function json_out(mixed $value): string
{
    return json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION
        | JSON_INVALID_UTF8_SUBSTITUTE) ?: 'null';
}

// ---------------------------------------------------------------------------------------------
// Encodings and identifiers
// ---------------------------------------------------------------------------------------------

function b64url(string $bytes): string
{
    return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
}

function b64url_decode(string $text): string|false
{
    if (!preg_match('~^[A-Za-z0-9_\-]*={0,2}$~', $text)) {
        return false;
    }
    $text = strtr(rtrim($text, '='), '-_', '+/');
    return base64_decode($text . str_repeat('=', (4 - strlen($text) % 4) % 4), true);
}

/** base64.b64decode(value, altchars=b"-_", validate=True): accepts both alphabets, padding required. */
function b64_key_decode(string $text): string|false
{
    if (!preg_match('~^[A-Za-z0-9_\-+/]*={0,2}$~', $text) || strlen($text) % 4 !== 0) {
        return false;
    }
    return base64_decode(strtr($text, '-_', '+/'), true);
}

function token_urlsafe(int $bytes): string
{
    return b64url(random_bytes($bytes));
}

function valid_oid(mixed $value): bool
{
    return is_string($value) && preg_match('~^[0-9a-fA-F]{24}$~D', $value) === 1;
}

function oid_or_null(mixed $value): ?ObjectId
{
    return valid_oid($value) ? new ObjectId($value) : null;
}

function sid(mixed $value): string
{
    return $value === null ? '' : (string)$value;
}

// ---------------------------------------------------------------------------------------------
// Time (Asia/Dhaka)
// ---------------------------------------------------------------------------------------------

function dhaka(): DateTimeZone
{
    static $zone;
    return $zone ??= new DateTimeZone('Asia/Dhaka');
}

function utc(): DateTimeZone
{
    static $zone;
    return $zone ??= new DateTimeZone('UTC');
}

function clock_now(): DateTimeImmutable
{
    return new DateTimeImmutable('now', dhaka());
}

/** datetime.isoformat() */
function iso(DateTimeInterface $moment): string
{
    $micro = (int)$moment->format('u');
    return $moment->format('Y-m-d\TH:i:s') . ($micro ? sprintf('.%06d', $micro) : '') . $moment->format('P');
}

function parse_iso(string $text): DateTimeImmutable
{
    return new DateTimeImmutable($text, dhaka());
}

function today(?DateTimeImmutable $now = null): string
{
    return ($now ?? clock_now())->format('Y-m-d');
}

function valid_date(mixed $text): bool
{
    if (!is_string($text) || !preg_match('~^(\d{4})-(\d{2})-(\d{2})$~D', $text, $m)) {
        return false;
    }
    return checkdate((int)$m[2], (int)$m[3], (int)$m[1]) && (int)$m[1] >= 1;
}

function add_days(string $date, int $days): string
{
    return (new DateTimeImmutable($date, utc()))->modify(($days >= 0 ? '+' : '') . $days . ' days')->format('Y-m-d');
}

function days_between(string $from, string $to): int
{
    return (int)round(((new DateTimeImmutable($to, utc()))->getTimestamp()
        - (new DateTimeImmutable($from, utc()))->getTimestamp()) / 86400);
}

function at_dhaka(string $date, string $clock): DateTimeImmutable
{
    return new DateTimeImmutable("{$date}T{$clock}:00", dhaka());
}

function utc_ms(?DateTimeImmutable $moment = null): \MongoDB\BSON\UTCDateTime
{
    return new \MongoDB\BSON\UTCDateTime((int)floor(($moment ?? new DateTimeImmutable('now', utc()))->format('U.u') * 1000));
}
