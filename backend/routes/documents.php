<?php
declare(strict_types=1);

namespace Somoy;

use MongoDB\BSON\ObjectId;

const UNREVIEWED = [['status' => ['$in' => [PENDING_REVIEW, EXTRACTED]]], ['status' => ['$exists' => false], 'review' => null]];

function report_scope(Request $req, array $profile): array
{
    return ['_id' => oid_or_null($req->param('report_id')), 'profile_id' => $profile['_id'], 'user_id' => $profile['user_id']];
}

function prescription_confirmation(Request $req, array $profile): array
{
    $scope = report_scope($req, $profile) + ['kind' => 'prescription'];
    $record = c('reports')->findOne($scope, ['review' => 1, 'review_revision' => 1]);
    if ($record === null) {
        fail(404, 'Prescription not found.');
    }
    return [$scope, $record];
}

function confirmation_schedules(array $lines, array $profile, string $start): array
{
    $routine = profile_routine($profile);
    $schedules = [];
    foreach ($lines as $index => $line) {
        $proposal = proposed_schedule($line, $routine, $start);
        if (!empty($proposal['requires_special_schedule']) || !$proposal['ends_on'] || !$proposal['doses']
            || !(strip($line['dosage']) !== '' || (strip($line['value']) !== '' && $proposal['quantities']))) {
            continue;
        }
        $schedules[] = ['line_index' => $index, 'label' => $line['label'], 'starts_on' => $start,
            'ends_on' => $proposal['ends_on'], 'doses' => $proposal['doses'], 'meal_basis' => $proposal['meal_basis']];
    }
    return $schedules;
}

function document_routes(Router $r): void
{
    $r->post('/api/profiles/{profile_id}/reports', function (Request $req) {
        $profile = owned_profile($req);
        $filename = query_str($req, 'filename');
        if ($filename === null) {
            throw new Invalid([['type' => 'missing', 'loc' => ['query', 'filename'], 'msg' => 'Field required', 'input' => null]]);
        }
        $kind = query_enum($req, 'kind', ['report', 'prescription'], 'report');
        $category = query_enum($req, 'category', ['blood', 'xray', 'mri', 'ct', 'diagnostic', 'discharge', 'other'], null);
        if (strip($filename) === '' || clen($filename) > 255) {
            fail(422, 'Choose a file with a valid name.');
        }
        $data = $req->body(DOCUMENT_BLOCK_BYTES, 'Choose a file up to 4 MB.');
        $mime = match (true) {
            str_starts_with($data, '%PDF-') => 'application/pdf',
            str_starts_with($data, "\x89PNG\r\n\x1a\n") => 'image/png',
            str_starts_with($data, "\xff\xd8\xff") => 'image/jpeg',
            default => null,
        };
        if (!$mime) {
            fail(415, 'Choose a PDF, JPEG or PNG report.');
        }
        $recordId = new ObjectId();
        try {
            $document = stored_document($data, (string)$recordId);
            $thumbnail = in_array($mime, IMAGE_TYPES, true) ? document_thumbnail($data) : null;
            if ($thumbnail) {
                $document['thumbnail'] = stored_document($thumbnail, "$recordId:thumbnail");
                $document['thumbnail_size'] = image_size($thumbnail);
            }
        } catch (DocumentKeyError) {
            fail(503, 'Secure document storage is unavailable.');
        }
        $record = ['_id' => $recordId, 'profile_id' => $profile['_id'], 'user_id' => $profile['user_id'], 'filename' => $filename,
            'content_type' => $mime, 'kind' => $kind] + $document + ['status' => PENDING_REVIEW];
        if ($category && $kind === 'report') {
            $record['category'] = $category;
        }
        c('reports')->insertOne($record);
        return ['id' => (string)$recordId, 'filename' => $filename, 'content_type' => $mime,
            'handwriting_available' => can_read_document($kind, $mime, handwriting_model())];
    }, 201);

    $r->get('/api/profiles/{profile_id}/reports/{report_id}', function (Request $req) {
        $profile = visible_profile($req);
        $offset = $req->query['offset'] ?? null;
        if ($offset !== null && (!is_string($offset) || !preg_match('~^\d+$~', $offset))) {
            throw new Invalid([['type' => 'greater_than_equal', 'loc' => ['query', 'offset'],
                'msg' => 'Input should be greater than or equal to 0', 'input' => $offset]]);
        }
        $reportId = $req->param('report_id');
        $record = valid_oid($reportId) ? c('reports')->findOne(['_id' => new ObjectId($reportId),
            'profile_id' => $profile['_id'], 'user_id' => $profile['user_id']]) : null;
        if ($record === null || (($profile['access'] ?? null) === 'viewer' && review_status($record) !== CONFIRMED)) {
            fail(404, 'Report not found.');
        }
        try {
            $content = (string)open_document($record, strtolower($reportId));
        } catch (DocumentKeyError) {
            fail(503, 'The original document is unavailable.');
        }
        if ($offset !== null) {
            $content = substr($content, (int)$offset, DOCUMENT_BLOCK_BYTES);
        }
        return new Response($content, 200, ['Content-Type' => $record['content_type'], 'Content-Disposition' => 'attachment']);
    });

    // Permanently removes a report or prescription with the schedules, dose logs and supply counts that came from it.
    $r->delete('/api/profiles/{profile_id}/reports/{report_id}', function (Request $req) {
        $profile = owned_profile($req);
        $reportId = $req->param('report_id');
        $recordId = oid_or_null($reportId);
        $scope = ['profile_id' => $profile['_id'], 'user_id' => $profile['user_id']];
        if (!c('reports')->deleteOne(['_id' => $recordId] + $scope)) {
            fail(404, 'Report not found.');
        }
        $removedPlans = c('medicine_plans')->deleteMany($scope + ['report_id' => $recordId]);
        c('dose_logs')->deleteMany($scope + ['prescription_id' => $reportId]);
        c('medicine_supplies')->deleteMany($scope + ['prescription_id' => $reportId]);
        if ($removedPlans) {
            queue_calendar_sync($profile);
        }
        return ['removed' => true];
    });

    $r->patch('/api/profiles/{profile_id}/reports/{report_id}', function (Request $req) {
        $profile = owned_profile($req);
        $name = strip(body($req, DocumentRename())['filename']);
        if ($name === '' || clen($name) > 255 || preg_match('~[\x00-\x1f\x7f]~', $name)) {
            fail(422, 'Enter a name up to 255 characters.');
        }
        if (!c('reports')->updateOne(report_scope($req, $profile), ['$set' => ['filename' => $name]])['matched']) {
            fail(404, 'Report not found.');
        }
        return ['id' => $req->param('report_id'), 'filename' => $name];
    });

    $r->get('/api/profiles/{profile_id}/reports/{report_id}/thumbnail', function (Request $req) {
        $profile = visible_profile($req);
        $scope = report_scope($req, $profile);
        $record = c('reports')->findOne($scope, ['thumbnail' => 1, 'status' => 1, 'review' => 1]);
        if (!$record || !t($record['thumbnail'] ?? null) || (($profile['access'] ?? null) === 'viewer' && review_status($record) !== CONFIRMED)) {
            fail(404, 'Preview unavailable.');
        }
        try {
            $content = (string)open_document($record['thumbnail'], "{$scope['_id']}:thumbnail");
        } catch (DocumentKeyError) {
            fail(503, 'Preview unavailable.');
        }
        return new Response($content, 200, ['Content-Type' => 'image/jpeg']);
    });

    $r->put('/api/profiles/{profile_id}/reports/{report_id}/thumbnail', function (Request $req) {
        $profile = owned_profile($req);
        $scope = report_scope($req, $profile);
        $thumbnail = document_thumbnail($req->body(512 * 1024, 'The PDF preview is too large.'));
        if (!$thumbnail) {
            fail(422, 'Choose a valid PDF preview image.');
        }
        try {
            $stored = stored_document($thumbnail, ($scope['_id'] === null ? 'None' : (string)$scope['_id']) . ':thumbnail');
        } catch (DocumentKeyError) {
            fail(503, 'Secure document storage is unavailable.');
        }
        $result = c('reports')->updateOne($scope + ['content_type' => 'application/pdf', 'thumbnail' => ['$exists' => false]],
            ['$set' => ['thumbnail' => $stored, 'thumbnail_size' => image_size($thumbnail)]]);
        if (!$result['matched']) {
            fail(404, 'No PDF is awaiting a preview.');
        }
        return ['saved' => true];
    });

    $r->post('/api/profiles/{profile_id}/reports/{report_id}/schedule-preview', function (Request $req) {
        $profile = owned_profile($req);
        $lines = body($req, list_of(ReviewedLine()));
        if (count($lines) < 1 || count($lines) > 100) {
            fail(422, 'Add between 1 and 100 prescription rows.');
        }
        [, $record] = prescription_confirmation($req, $profile);
        return ['revision' => $record['review_revision'] ?? 0, 'schedules' => confirmation_schedules($lines, $profile, today())];
    });

    $r->post('/api/profiles/{profile_id}/reports/{report_id}/confirm-prescription', function (Request $req) {
        $profile = owned_profile($req);
        $data = body($req, PrescriptionReview());
        [$scope, $record] = prescription_confirmation($req, $profile);
        $review = ['recorded_on' => $data['recorded_on'], 'lines' => $data['lines'], 'doctor' => $data['doctor'],
            'confirmation_id' => $data['confirmation_id']];
        if (($record['review']['confirmation_id'] ?? null) === $data['confirmation_id']) {
            if ($record['review'] != $review) {
                fail(409, 'This confirmation was already saved. Reopen the prescription to edit it.');
            }
            queue_calendar_sync($profile);
            return ['confirmed' => true];
        }
        $revision = (int)($record['review_revision'] ?? 0);
        if ($revision !== $data['expected_revision']) {
            fail(409, 'Someone updated this prescription. Reopen it to review the current details.');
        }
        $now = clock_now();
        $schedules = confirmation_schedules($review['lines'], $profile, today($now));
        if ($schedules != $data['approved_schedules']) {
            fail(409, 'The schedule preview changed. Review the updated times before selecting Done.');
        }

        // Plans are invisible until the matching prescription revision is confirmed.
        $plans = c('medicine_plans');
        foreach ($schedules as $schedule) {
            $index = $schedule['line_index'];
            $source = ['profile_id' => $scope['profile_id'], 'user_id' => $scope['user_id'], 'report_id' => $scope['_id'],
                'line_index' => $index, 'source_version' => source_version($review, $index, $revision + 1)];
            $plan = $source + ['source_label' => $schedule['label'], 'starts_on' => $schedule['starts_on'],
                'ends_on' => $schedule['ends_on'], 'times' => array_column($schedule['doses'], 'at'),
                'dose_attributes' => $schedule['doses'], 'supply_total' => null, 'refill_at' => 3,
                'enabled' => true, 'revision' => 0, 'history' => [['action' => 'created', 'at' => iso($now)]]];
            if ($schedule['meal_basis']) {
                $plan['meal_basis'] = $schedule['meal_basis'];
                $plan['routine_from'] = $schedule['starts_on'];
            }
            try {
                $plans->updateOne($source, ['$setOnInsert' => $plan], true);
            } catch (DuplicateKey $error) {
                if (!$plans->findOne($source, ['_id' => 1])) {
                    throw $error;
                }
            }
        }
        $scope['review_revision'] = array_key_exists('review_revision', $record) ? $record['review_revision'] : ['$exists' => false];
        $result = c('reports')->updateOne($scope, ['$set' => ['status' => CONFIRMED, 'review' => $review],
            '$inc' => ['review_revision' => 1], '$unset' => ['extraction' => '']]);
        if (!$result['matched']) {
            if (!c('reports')->findOne(['review_revision' => $revision + 1, 'review' => $review] + $scope)) {
                foreach ($schedules as $schedule) {
                    $index = $schedule['line_index'];
                    $plans->deleteOne(['report_id' => $scope['_id'], 'profile_id' => $scope['profile_id'], 'user_id' => $scope['user_id'],
                        'line_index' => $index, 'source_version' => source_version($review, $index, $revision + 1)]);
                }
                fail(409, 'Someone updated this prescription. Reopen it to review the current details.');
            }
        }
        queue_calendar_sync($profile);
        return ['confirmed' => true];
    });

    $r->get('/api/profiles/{profile_id}/reports/{report_id}/extract', function (Request $req) {
        $profile = owned_profile($req);
        $record = c('reports')->findOne(report_scope($req, $profile) + ['status' => EXTRACTED], ['extraction' => 1]);
        if (!$record || !t($record['extraction'] ?? null)) {
            fail(404, 'This document has no unverified extraction.');
        }
        return $record['extraction'];
    });

    $r->post('/api/profiles/{profile_id}/reports/{report_id}/extract', function (Request $req) {
        $profile = owned_profile($req);
        $data = body($req, ExtractedText());
        $query = report_scope($req, $profile);
        $record = c('reports')->findOne($query, ['kind' => 1, 'status' => 1, 'review' => 1, 'content_type' => 1]);
        if ($record === null) {
            fail(404, 'Record not found.');
        }
        if (!in_array($record['content_type'] ?? null, ['image/png', 'image/jpeg', 'application/pdf'], true)) {
            fail(415, 'Text extraction is unavailable for this file type.');
        }
        $text = strip($data['text']);
        $lines = ($record['kind'] ?? null) === 'prescription' ? suggested_prescription_rows($text) : suggested_report_rows($text);
        $draft = ['text' => $text, 'truncated' => $data['truncated'], 'lines' => $lines];
        if (!c('reports')->updateOne($query + ['$or' => UNREVIEWED], ['$set' => ['status' => EXTRACTED, 'extraction' => $draft]])['matched']) {
            fail(409, 'This document has already been reviewed.');
        }
        return $draft;
    });

    $r->post('/api/profiles/{profile_id}/reports/{report_id}/extract-handwriting', function (Request $req) {
        $profile = owned_profile($req);
        $crop = body($req, HandwritingCrop(), true);
        $scope = report_scope($req, $profile);
        $record = c('reports')->findOne($scope, ['status' => 1, 'review' => 1, 'content_type' => 1, 'kind' => 1]);
        if ($record === null) {
            fail(404, 'Document not found.');
        }
        $kind = $record['kind'] ?? 'report';
        if (review_status($record) === CONFIRMED) {
            fail(409, 'This prescription has already been reviewed.');
        }
        $model = handwriting_model();
        if (!$model) {
            fail(503, 'Handwriting recognition is unavailable. You can still enter the details manually.');
        }
        $mime = $record['content_type'] ?? null;
        if (!can_read_document($kind, $mime, $model) || ($mime === 'application/pdf' && $crop)) {
            fail(415, 'Use a supported document image or a full PDF.');
        }
        // Both the read and the final write require an unconfirmed prescription.
        $scope['$or'] = UNREVIEWED;
        $source = c('reports')->findOne($scope, ['content' => 1, 'content_nonce' => 1]);
        if (!$source) {
            fail(409, 'This prescription is no longer available for extraction.');
        }
        try {
            $image = open_document($source, (string)$scope['_id']);
        } catch (DocumentKeyError) {
            fail(503, 'The original document is unavailable.');
        }
        if (!is_string($image) || $image === '' || strlen($image) > DOCUMENT_BLOCK_BYTES) {
            fail(415, 'Use a JPEG or PNG photo up to 4 MB to read handwriting.');
        }
        if (isset(CLOUD_HANDWRITING_PROVIDERS[$model])) {
            reserve_cloud_ai_request($model);
        }
        @ini_set('memory_limit', '1024M');
        try {
            // Gemini reads everything; there is no fallback to text-only OCR, which cannot read handwriting.
            $draft = $model === GOOGLE_GEMINI ? read_document_with_gemini($image, $mime, $kind, $crop)
                : read_prescription_image($image, $model, $crop);
        } catch (InvalidHandwritingImage) {
            fail(422, 'Use a clear JPEG or PNG photo under 24 megapixels.');
        } catch (HandwritingUnavailable) {
            fail(503, 'The document reader could not finish. Try again later or enter the details manually.');
        }
        if ($draft['lines'] || t($draft['text'] ?? null)) {
            $extraction = array_intersect_key($draft, array_flip(['method', 'provider', 'lines', 'recorded_on', 'doctor']));
            if (t($draft['text'] ?? null)) {
                $extraction['text'] = mb_substr($draft['text'], 0, 4000);
            }
            if (!c('reports')->updateOne($scope, ['$set' => ['status' => EXTRACTED, 'extraction' => $extraction]])['matched']) {
                fail(409, 'This prescription is no longer available for extraction.');
            }
        }
        return $draft;
    });

    $r->get('/api/profiles/{profile_id}/reports/{report_id}/analysis', function (Request $req) {
        $profile = visible_profile($req);
        $record = c('reports')->findOne(report_scope($req, $profile), ['kind' => 1, 'status' => 1, 'review' => 1]);
        if (!$record || ($record['kind'] ?? 'report') !== 'report') {
            fail(404, 'Report not found.');
        }
        if (review_status($record) !== CONFIRMED) {
            if (($profile['access'] ?? null) === 'viewer') {
                fail(404, 'Report not found.');
            }
            fail(409, 'Check and confirm the report before viewing its analysis.');
        }
        return ['lines' => array_map(analyze_line(...), $record['review']['lines'])];
    });

    $r->get('/api/profiles/{profile_id}/reports/{report_id}/prescription', function (Request $req) {
        $profile = owned_profile($req);
        $record = c('reports')->findOne(report_scope($req, $profile), ['kind' => 1, 'status' => 1, 'review' => 1]);
        if (!$record || ($record['kind'] ?? null) !== 'prescription') {
            fail(404, 'Prescription not found.');
        }
        if (review_status($record) !== CONFIRMED) {
            fail(409, 'Check and confirm the prescription before viewing its schedule.');
        }
        return ['recorded_on' => (string)$record['review']['recorded_on'],
            'lines' => array_map(analyze_prescription_line(...), $record['review']['lines'])];
    });

    $r->post('/api/profiles/{profile_id}/reports/{report_id}/confirm', function (Request $req) {
        $profile = owned_profile($req);
        $review = body($req, RecordReview());
        $query = report_scope($req, $profile) + ['$or' => [['status' => ['$in' => [PENDING_REVIEW, EXTRACTED, CONFIRMED]]],
            ['status' => ['$exists' => false]]]];
        $needsPrescription = (bool)array_filter($review['lines'], fn($line) => strip($line['value']) === '');
        if ($needsPrescription) {
            $query['kind'] = 'prescription';
        }
        unset($review['verified_against_original']);
        $updated = c('reports')->updateOne($query, ['$set' => ['review' => $review, 'status' => CONFIRMED],
            '$unset' => ['extraction' => ''], '$inc' => ['review_revision' => 1]]);
        if (!$updated['matched']) {
            if ($needsPrescription) {
                fail(422, 'Every report row needs a result before confirmation.');
            }
            fail(404, 'Record not found.');
        }
        queue_calendar_sync($profile);
        return ['confirmed' => true];
    });
}
