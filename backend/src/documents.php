<?php
declare(strict_types=1);

namespace Somoy;

use MongoDB\BSON\Binary;

final class DocumentKeyError extends \Exception
{
}

final class InvalidHandwritingImage extends \Exception
{
}

const IMAGE_TYPES = ['image/jpeg', 'image/png'];
const MAX_PHOTO_PIXELS = 24_000_000;

// ---------------------------------------------------------------------------------------------
// Encrypted originals (AES-256-GCM, compatible with the Python `cryptography` AESGCM format)
// ---------------------------------------------------------------------------------------------

function document_key(): ?string
{
    $value = trim(env('SOMOY_DOCUMENT_KEY'));
    if ($value === '') {
        return null;
    }
    $key = b64_key_decode($value);
    if ($key === false || strlen($key) !== 32) {
        throw new DocumentKeyError('AES-256 requires a 32-byte key');
    }
    return $key;
}

function aes_gcm_seal(string $key, string $nonce, string $plain, string $aad): string
{
    $cipher = openssl_encrypt($plain, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $nonce, $tag, $aad, 16);
    if ($cipher === false) {
        throw new \RuntimeException('Encryption failed');
    }
    return $cipher . $tag;
}

function aes_gcm_open(string $key, string $nonce, string $sealed, string $aad): string|false
{
    if (strlen($sealed) < 16 || strlen($nonce) !== 12) {
        return false;
    }
    return openssl_decrypt(substr($sealed, 0, -16), 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $nonce, substr($sealed, -16), $aad);
}

function bytes_of(mixed $value): ?string
{
    if ($value instanceof Binary) {
        return $value->getData();
    }
    return is_string($value) ? $value : null;
}

function binary(string $bytes): Binary
{
    return new Binary($bytes, Binary::TYPE_GENERIC);
}

function stored_document(string $content, string $recordId): array
{
    $key = document_key();
    if ($key === null) {
        return ['content' => binary($content)];
    }
    $nonce = random_bytes(12);
    return ['content' => binary(aes_gcm_seal($key, $nonce, $content, $recordId)), 'content_nonce' => binary($nonce)];
}

function open_document(array $record, string $recordId): ?string
{
    $content = bytes_of($record['content'] ?? null);
    if (!array_key_exists('content_nonce', $record)) {
        return $content;
    }
    $key = document_key();
    if ($key === null || $content === null) {
        throw new DocumentKeyError();
    }
    $plain = aes_gcm_open($key, (string)bytes_of($record['content_nonce']), $content, $recordId);
    if ($plain === false) {
        throw new DocumentKeyError();
    }
    return $plain;
}

/** Gemini reads every report and prescription, photo or PDF; the older readers only prescription photos. */
function can_read_document(?string $kind, ?string $mime, ?string $model): bool
{
    if ($model === GOOGLE_GEMINI) {
        return in_array($mime, IMAGE_TYPES, true) || $mime === 'application/pdf';
    }
    return t($model) && $kind === 'prescription' && in_array($mime, IMAGE_TYPES, true);
}

// ---------------------------------------------------------------------------------------------
// Photos (GD)
// ---------------------------------------------------------------------------------------------

/** Opens a JPEG or PNG upright, refusing animations and anything over 24 megapixels. */
function open_photo(string $data): \GdImage
{
    $info = @getimagesizefromstring($data);
    if (!$info || !in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG], true)) {
        throw new InvalidHandwritingImage();
    }
    if ($info[0] * $info[1] > MAX_PHOTO_PIXELS || ($info[2] === IMAGETYPE_PNG && png_is_animated($data))) {
        throw new InvalidHandwritingImage();
    }
    $image = @imagecreatefromstring($data);
    if (!$image) {
        throw new InvalidHandwritingImage();
    }
    if ($info[2] === IMAGETYPE_JPEG) {
        $image = exif_upright($image, jpeg_orientation($data));
    }
    return $image;
}

function png_is_animated(string $data): bool
{
    $idat = strpos($data, 'IDAT');
    $actl = strpos($data, 'acTL');
    return $actl !== false && ($idat === false || $actl < $idat);
}

/** The EXIF orientation of a JPEG (1 when absent), read without the exif extension. */
function jpeg_orientation(string $data): int
{
    $offset = 2;
    $length = strlen($data);
    while ($offset + 4 <= $length && $data[$offset] === "\xFF") {
        $marker = ord($data[$offset + 1]);
        $size = unpack('n', substr($data, $offset + 2, 2))[1];
        if ($marker === 0xE1 && substr($data, $offset + 4, 6) === "Exif\0\0") {
            $tiff = $offset + 10;
            $little = substr($data, $tiff, 2) === 'II';
            $u16 = fn($at) => unpack($little ? 'v' : 'n', substr($data, $at, 2))[1] ?? 0;
            $u32 = fn($at) => unpack($little ? 'V' : 'N', substr($data, $at, 4))[1] ?? 0;
            $ifd = $tiff + $u32($tiff + 4);
            $entries = $u16($ifd);
            for ($n = 0; $n < $entries && $ifd + 2 + ($n + 1) * 12 <= $length; $n++) {
                $entry = $ifd + 2 + $n * 12;
                if ($u16($entry) === 0x0112) {
                    $value = $u16($entry + 8);
                    return $value >= 1 && $value <= 8 ? $value : 1;
                }
            }
            return 1;
        }
        if ($marker === 0xDA) {
            break;
        }
        $offset += 2 + $size;
    }
    return 1;
}

function exif_upright(\GdImage $image, int $orientation): \GdImage
{
    if (in_array($orientation, [2, 4, 5, 7], true)) {
        imageflip($image, IMG_FLIP_HORIZONTAL);
    }
    $angle = match ($orientation) {
        3, 4 => 180, 5, 6 => 270, 7, 8 => 90, default => 0,
    };
    if ($angle) {
        $rotated = imagerotate($image, $angle, 0);
        if ($rotated) {
            $image = $rotated;
        }
    }
    return $image;
}

/** Shrinks to fit inside $maxWidth × $maxHeight (never enlarges) onto white, like Pillow's thumbnail(). */
function fit_on_white(\GdImage $image, int $maxWidth, int $maxHeight, ?array $crop = null): \GdImage
{
    [$x, $y, $width, $height] = [0, 0, imagesx($image), imagesy($image)];
    if ($crop) {
        $x = intdiv($width * $crop['left'], 100);
        $y = intdiv($height * $crop['top'], 100);
        $right = intdiv($width * $crop['right'] + 99, 100);
        $bottom = intdiv($height * $crop['bottom'] + 99, 100);
        [$width, $height] = [max(1, $right - $x), max(1, $bottom - $y)];
    }
    $scale = min(1, $maxWidth / $width, $maxHeight / $height);
    $newWidth = max(1, (int)round($width * $scale));
    $newHeight = max(1, (int)round($height * $scale));
    $canvas = imagecreatetruecolor($newWidth, $newHeight);
    imagefill($canvas, 0, 0, imagecolorallocate($canvas, 255, 255, 255));
    imagealphablending($canvas, true);
    imagecopyresampled($canvas, $image, 0, 0, $x, $y, $newWidth, $newHeight, $width, $height);
    return $canvas;
}

function jpeg_bytes(\GdImage $image, int $quality): string
{
    ob_start();
    imagejpeg($image, null, $quality);
    return (string)ob_get_clean();
}

function png_bytes(\GdImage $image): string
{
    ob_start();
    imagepng($image);
    return (string)ob_get_clean();
}

/** A 360×480 JPEG preview of a photo, or null if it is not a usable JPEG or PNG. */
function document_thumbnail(string $data): ?string
{
    try {
        return jpeg_bytes(fit_on_white(open_photo($data), 360, 480), 84);
    } catch (InvalidHandwritingImage|\ValueError) {
        return null;
    }
}

function image_size(string $data): array
{
    $info = getimagesizefromstring($data);
    return [$info[0], $info[1]];
}

/** Stretch the tones like Pillow's autocontrast(preserve_tone=True), from a sampled luminance range. */
function autocontrast(\GdImage $image): void
{
    [$width, $height] = [imagesx($image), imagesy($image)];
    $step = max(1, (int)floor(sqrt($width * $height / 40000)));
    [$low, $high] = [255, 0];
    for ($y = 0; $y < $height; $y += $step) {
        for ($x = 0; $x < $width; $x += $step) {
            $rgb = imagecolorat($image, $x, $y);
            $luma = (int)round(((($rgb >> 16) & 255) * 299 + (($rgb >> 8) & 255) * 587 + ($rgb & 255) * 114) / 1000);
            $low = min($low, $luma);
            $high = max($high, $luma);
        }
    }
    if ($high - $low < 2 || ($low === 0 && $high === 255)) {
        return;
    }
    imagefilter($image, IMG_FILTER_BRIGHTNESS, (int)round(127.5 - ($low + $high) / 2));
    $scale = min(4, 255 / ($high - $low));
    imagefilter($image, IMG_FILTER_CONTRAST, (int)round(100 - 100 * sqrt($scale)));
}

/** Normalize a phone photo for a reader while preserving the stored original. */
function prepare_prescription_photo(string $image, ?array $crop = null, bool $jpeg = false, array $maxSize = [2048, 2048],
                                    bool $enhance = true): string
{
    try {
        $photo = fit_on_white(open_photo($image), $maxSize[0], $maxSize[1], $crop);
    } catch (\ValueError $error) {
        throw new InvalidHandwritingImage('', 0, $error);
    }
    if ($enhance) {
        autocontrast($photo);
    }
    return $jpeg ? jpeg_bytes($photo, 94) : png_bytes($photo);
}
