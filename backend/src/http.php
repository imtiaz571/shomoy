<?php
declare(strict_types=1);

namespace Somoy;

final class HttpError extends \Exception
{
    public function __construct(public int $status, public mixed $detail = null, public array $headers = [])
    {
        parent::__construct(is_string($detail) ? $detail : "HTTP $status");
    }
}

/** Mappings that Python sends as {} even when empty (PHP would send []). */
const OBJECT_KEYS = ['quantities' => true];

function objects_where_empty(mixed $data): mixed
{
    if (!is_array($data)) {
        return $data;
    }
    foreach ($data as $key => $value) {
        if ($value === [] && is_string($key) && isset(OBJECT_KEYS[$key])) {
            $data[$key] = new \stdClass();
        } elseif (is_array($value)) {
            $data[$key] = objects_where_empty($value);
        }
    }
    return $data;
}

function fail(int $status, mixed $detail): never
{
    throw new HttpError($status, $detail);
}

final class Response
{
    public function __construct(public string $body = '', public int $status = 200, public array $headers = [])
    {
    }

    public static function json(mixed $data, int $status = 200): self
    {
        return new self(json_out(objects_where_empty($data)), $status, ['Content-Type' => 'application/json']);
    }

    public static function redirect(string $url, int $status = 303): self
    {
        return new self('', $status, ['Location' => $url]);
    }
}

final class Request
{
    public array $params = [];
    private ?string $raw = null;

    public function __construct(public string $method, public string $path, public array $query, private array $headers)
    {
    }

    public static function fromGlobals(): self
    {
        $query = $_GET;
        $path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
        $path = is_string($path) ? rawurldecode($path) : '/';
        // Vercel's rewrite keeps the original path in REQUEST_URI and also copies it, with a stray trailing
        // space, into the query. Only fall back to the query when the URI names the function file itself.
        if ((!str_starts_with($path, '/api/') || $path === '/api/index.php')
            && isset($query['__somoy_api_path']) && is_string($query['__somoy_api_path'])) {
            $path = '/api/' . trim($query['__somoy_api_path'], " /");
        }
        unset($query['__somoy_api_path']);
        $headers = [];
        foreach ($_SERVER as $key => $value) {
            if (str_starts_with($key, 'HTTP_')) {
                $headers[strtolower(str_replace('_', '-', substr($key, 5)))] = (string)$value;
            }
        }
        foreach (['CONTENT_TYPE' => 'content-type', 'CONTENT_LENGTH' => 'content-length'] as $key => $name) {
            if (isset($_SERVER[$key])) {
                $headers[$name] = (string)$_SERVER[$key];
            }
        }
        if (!isset($headers['authorization']) && function_exists('getallheaders')) {
            foreach (getallheaders() as $name => $value) {
                if (strtolower($name) === 'authorization') {
                    $headers['authorization'] = $value;
                }
            }
        }
        return new self(strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET'), $path, $query, $headers);
    }

    public function header(string $name): ?string
    {
        return $this->headers[strtolower($name)] ?? null;
    }

    public function param(string $name): string
    {
        return $this->params[$name];
    }

    /** The raw body, refused with $status once it passes $limit bytes. */
    public function body(int $limit = 16 * 1024 * 1024, string $tooLarge = 'Request body too large.'): string
    {
        if ($this->raw !== null) {
            if (strlen($this->raw) > $limit) {
                fail(413, $tooLarge);
            }
            return $this->raw;
        }
        $stream = fopen('php://input', 'rb');
        $data = '';
        while ($stream && !feof($stream)) {
            $chunk = fread($stream, 65536);
            if ($chunk === false) {
                break;
            }
            if (strlen($data) + strlen($chunk) > $limit) {
                fclose($stream);
                fail(413, $tooLarge);
            }
            $data .= $chunk;
        }
        if ($stream) {
            fclose($stream);
        }
        return $this->raw = $data;
    }

    /** The JSON body, or Missing when the request has none. */
    public function json(): mixed
    {
        $raw = $this->body();
        if (trim($raw) === '') {
            return missing();
        }
        try {
            return json_decode($raw, true, 128, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            throw new Invalid([['type' => 'json_invalid', 'loc' => ['body', 0], 'msg' => 'JSON decode error',
                'input' => new \stdClass(), 'ctx' => ['error' => 'Invalid JSON']]]);
        }
    }
}

final class Router
{
    private array $routes = [];

    public function add(string $method, string $pattern, callable $handler, int $status = 200): void
    {
        $regex = preg_replace('~\\\\\{([a-z_]+)\\\\\}~', '(?P<$1>[^/]+)', preg_quote($pattern, '~'));
        $this->routes[] = [$method, '~^' . $regex . '$~D', $handler, $status];
    }

    public function get(string $p, callable $h, int $s = 200): void { $this->add('GET', $p, $h, $s); }
    public function post(string $p, callable $h, int $s = 200): void { $this->add('POST', $p, $h, $s); }
    public function put(string $p, callable $h, int $s = 200): void { $this->add('PUT', $p, $h, $s); }
    public function patch(string $p, callable $h, int $s = 200): void { $this->add('PATCH', $p, $h, $s); }
    public function delete(string $p, callable $h, int $s = 200): void { $this->add('DELETE', $p, $h, $s); }

    public function dispatch(Request $request): Response
    {
        $allowed = false;
        foreach ($this->routes as [$method, $regex, $handler, $status]) {
            if (!preg_match($regex, $request->path, $m)) {
                continue;
            }
            if ($method !== $request->method) {
                $allowed = true;
                continue;
            }
            $request->params = array_filter($m, 'is_string', ARRAY_FILTER_USE_KEY);
            $result = $handler($request);
            return $result instanceof Response ? $result : Response::json($result, $status);
        }
        return $allowed ? Response::json(['detail' => 'Method Not Allowed'], 405)
            : Response::json(['detail' => 'Not Found'], 404);
    }
}

// ---------------------------------------------------------------------------------------------
// Work that runs once the response is on its way (FastAPI's BackgroundTasks)
// ---------------------------------------------------------------------------------------------

function defer(callable $task): void
{
    $GLOBALS['somoy_deferred'][] = $task;
}

function run_deferred(): void
{
    while ($task = array_shift($GLOBALS['somoy_deferred'])) {
        try {
            $task();
        } catch (\Throwable $error) {
            error_log('SOMOY background task failed: ' . $error::class . ': ' . $error->getMessage());
        }
    }
}

// ---------------------------------------------------------------------------------------------
// Query-string parameters, parsed like FastAPI does
// ---------------------------------------------------------------------------------------------

function query_bool(Request $request, string $name, bool $default = false): bool
{
    $value = $request->query[$name] ?? null;
    if ($value === null) {
        return $default;
    }
    $parsed = parse_bool($value);
    if ($parsed === null) {
        throw new Invalid([['type' => 'bool_parsing', 'loc' => ['query', $name],
            'msg' => 'Input should be a valid boolean, unable to interpret input', 'input' => $value]]);
    }
    return $parsed;
}

function query_date(Request $request, string $name): ?string
{
    $value = $request->query[$name] ?? null;
    if ($value === null) {
        return null;
    }
    if (!valid_date($value)) {
        throw new Invalid([['type' => 'date_from_datetime_parsing', 'loc' => ['query', $name],
            'msg' => 'Input should be a valid date or datetime, invalid character in year', 'input' => $value]]);
    }
    return $value;
}

function query_str(Request $request, string $name, ?string $default = null): ?string
{
    $value = $request->query[$name] ?? $default;
    return is_string($value) ? $value : $default;
}

function query_enum(Request $request, string $name, array $choices, ?string $default): ?string
{
    $value = $request->query[$name] ?? null;
    if ($value === null) {
        return $default;
    }
    if (!in_array($value, $choices, true)) {
        throw new Invalid([['type' => 'literal_error', 'loc' => ['query', $name],
            'msg' => 'Input should be ' . choices_text($choices), 'input' => $value]]);
    }
    return $value;
}
