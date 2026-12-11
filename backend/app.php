<?php
declare(strict_types=1);

namespace Somoy;

// SOMOY API. Production: api/index.php on Vercel. Locally: php -S 127.0.0.1:8000 api/index.php

foreach (['core', 'http', 'db', 'validate', 'security', 'safety', 'parsers', 'prescriptions', 'schedule', 'reports',
    'documents', 'handwriting', 'assistant', 'integrations'] as $file) {
    require_once __DIR__ . "/src/$file.php";
}
foreach (['auth', 'profiles', 'medicines', 'documents', 'assistant'] as $file) {
    require_once __DIR__ . "/routes/$file.php";
}

load_env(__DIR__ . '/.env');
$GLOBALS['somoy_deferred'] = [];

function router(): Router
{
    $router = new Router();
    auth_routes($router);
    profile_routes($router);
    assistant_routes($router);
    document_routes($router);
    medicine_routes($router);
    calendar_routes($router);
    reminder_routes($router);
    return $router;
}

function allowed_origin(?string $origin): ?string
{
    if ($origin === null || $origin === '') {
        return null;
    }
    $origins = array_filter(array_map(fn($value) => rtrim(trim($value), '/'), explode(',', env('SOMOY_FRONTEND_ORIGINS'))));
    if (in_array($origin, $origins, true) || preg_match('~^http://(localhost|127\.0\.0\.1)(:\d+)?$~D', $origin)) {
        return $origin;
    }
    return null;
}

function handle(Request $request): Response
{
    $origin = allowed_origin($request->header('origin'));
    if ($request->method === 'OPTIONS' && $request->header('access-control-request-method') !== null) {
        $response = new Response('OK', $origin ? 200 : 400, ['Content-Type' => 'text/plain']);
        if ($origin) {
            $response->headers += ['Access-Control-Allow-Origin' => $origin,
                'Access-Control-Allow-Methods' => 'GET, POST, PUT, PATCH, DELETE',
                'Access-Control-Allow-Headers' => 'Authorization, Content-Type', 'Access-Control-Max-Age' => '600'];
        }
        $response->headers['Vary'] = 'Origin';
        return $response;
    }
    try {
        $response = router()->dispatch($request);
    } catch (HttpError $error) {
        $response = Response::json(['detail' => $error->detail], $error->status);
        $response->headers += $error->headers;
    } catch (Invalid $error) {
        $response = Response::json(['detail' => $error->errors], 422);
    } catch (\Throwable $error) {
        error_log('SOMOY API error: ' . $error::class . ': ' . $error->getMessage() . ' at ' . $error->getFile() . ':' . $error->getLine());
        $response = new Response('Internal Server Error', 500, ['Content-Type' => 'text/plain; charset=utf-8']);
    }
    if ($origin) {
        $response->headers['Access-Control-Allow-Origin'] = $origin;
        $response->headers['Vary'] = 'Origin';
    }
    return $response;
}

function serve(): void
{
    $started = hrtime(true);
    $request = Request::fromGlobals();
    $response = handle($request);
    if (str_starts_with($request->path, '/api/')) {
        $response->headers['Cache-Control'] = 'private, no-store';
        $response->headers['Server-Timing'] = sprintf('db;dur=%.1f;desc="%d queries", total;dur=%.1f',
            Db::$ms, Db::$queries, (hrtime(true) - $started) / 1e6);
    }
    // Serverless functions may be frozen as soon as the response is out, so there background work runs first.
    if (env('VERCEL') !== '') {
        run_deferred();
    }
    http_response_code($response->status);
    $response->headers['Content-Length'] = (string)strlen($response->body);
    if (!empty($GLOBALS['somoy_deferred'])) {
        $response->headers['Connection'] = 'close';
    }
    foreach ($response->headers as $name => $value) {
        header("$name: $value");
    }
    if ($request->method !== 'HEAD') {
        echo $response->body;
    }
    if (!empty($GLOBALS['somoy_deferred'])) {
        ignore_user_abort(true);
        if (function_exists('fastcgi_finish_request')) {
            fastcgi_finish_request();
        } else {
            while (ob_get_level() > 0) {
                ob_end_flush();
            }
            flush();
        }
        run_deferred();
    }
}
