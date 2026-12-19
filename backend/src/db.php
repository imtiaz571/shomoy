<?php
declare(strict_types=1);

namespace Somoy;

use MongoDB\BSON\ObjectId;
use MongoDB\Driver\BulkWrite;
use MongoDB\Driver\Command;
use MongoDB\Driver\Exception\BulkWriteException;
use MongoDB\Driver\Exception\CommandException;
use MongoDB\Driver\Manager;
use MongoDB\Driver\Query;

const TYPEMAP = ['root' => 'array', 'document' => 'array', 'array' => 'array'];

final class DuplicateKey extends \RuntimeException
{
}

/** The MongoDB database and JWT secret every route uses. */
final class Db
{
    public static int $queries = 0;
    public static float $ms = 0.0;
    private static ?Manager $manager = null;
    private static array $collections = [];

    public static function config(): array
    {
        $secret = env('JWT_SECRET');
        $uri = env('MONGODB_URI');
        if (strlen($secret) < 32 || $uri === '') {
            throw new \RuntimeException('Configure MONGODB_URI and a JWT_SECRET of at least 32 characters');
        }
        return [$uri, env('MONGODB_DB', 'somoy') ?: 'somoy', $secret];
    }

    public static function secret(): string
    {
        return self::config()[2];
    }

    public static function name(): string
    {
        return self::config()[1];
    }

    public static function manager(): Manager
    {
        if (self::$manager === null) {
            [$uri] = self::config();
            $manager = self::$manager = new Manager($uri, ['serverSelectionTimeoutMS' => 8000, 'appname' => 'somoy-api']);
            // Building indexes costs a dozen round trips. On Vercel every cold start would pay
            // for it, so production runs backend/scripts/create_indexes.php once instead.
            if (env('VERCEL') === '') {
                ensure_indexes_once();
            }
            return $manager;
        }
        return self::$manager;
    }

    public static function c(string $name): Collection
    {
        return self::$collections[$name] ??= new Collection($name);
    }

    public static function time(callable $operation): mixed
    {
        $started = hrtime(true);
        try {
            return $operation();
        } finally {
            self::$queries++;
            self::$ms += (hrtime(true) - $started) / 1e6;
        }
    }
}

function c(string $name): Collection
{
    return Db::c($name);
}

/** BSON needs a document where PHP has an empty array. */
function doc(array $value): array|\stdClass
{
    return $value === [] ? new \stdClass() : $value;
}

final class Collection
{
    public function __construct(public string $name)
    {
    }

    private function ns(): string
    {
        return Db::name() . '.' . $this->name;
    }

    public function find(array $filter, ?array $projection = null, ?array $sort = null, int $limit = 0): array
    {
        $options = [];
        if ($projection) {
            $options['projection'] = $projection;
        }
        if ($sort) {
            $options['sort'] = $sort;
        }
        if ($limit) {
            $options['limit'] = $limit;
        }
        $cursor = Db::time(fn() => Db::manager()->executeQuery($this->ns(), new Query(doc($filter), $options)));
        $cursor->setTypeMap(TYPEMAP);
        return $cursor->toArray();
    }

    public function findOne(array $filter, ?array $projection = null): ?array
    {
        return $this->find($filter, $projection, null, 1)[0] ?? null;
    }

    public function insertOne(array $document): mixed
    {
        $document['_id'] ??= new ObjectId();
        $bulk = new BulkWrite();
        $bulk->insert($document);
        $this->write($bulk);
        return $document['_id'];
    }

    /** @return array{matched:int, modified:int, upserted_id:mixed} */
    public function updateOne(array $filter, array $update, bool $upsert = false): array
    {
        return $this->update($filter, $update, $upsert, false);
    }

    public function updateMany(array $filter, array $update): array
    {
        return $this->update($filter, $update, false, true);
    }

    private function update(array $filter, array $update, bool $upsert, bool $multi): array
    {
        $bulk = new BulkWrite();
        $bulk->update(doc($filter), $update, ['upsert' => $upsert, 'multi' => $multi]);
        $result = $this->write($bulk);
        $upserted = $result->getUpsertedIds();
        return ['matched' => (int)$result->getMatchedCount(), 'modified' => (int)$result->getModifiedCount(),
            'upserted_id' => $upserted ? reset($upserted) : null];
    }

    public function deleteOne(array $filter): int
    {
        $bulk = new BulkWrite();
        $bulk->delete(doc($filter), ['limit' => 1]);
        return (int)$this->write($bulk)->getDeletedCount();
    }

    public function deleteMany(array $filter): int
    {
        $bulk = new BulkWrite();
        $bulk->delete(doc($filter), ['limit' => 0]);
        return (int)$this->write($bulk)->getDeletedCount();
    }

    public function findOneAndUpdate(array $filter, array $update, bool $returnNew = false): ?array
    {
        $command = new Command(['findAndModify' => $this->name, 'query' => doc($filter), 'update' => $update,
            'new' => $returnNew]);
        try {
            $cursor = Db::time(fn() => Db::manager()->executeCommand(Db::name(), $command));
        } catch (CommandException $error) {
            if ($error->getCode() === 11000) {
                throw new DuplicateKey($error->getMessage(), 11000, $error);
            }
            throw $error;
        }
        $cursor->setTypeMap(TYPEMAP);
        $value = $cursor->toArray()[0]['value'] ?? null;
        return is_array($value) ? $value : null;
    }

    public function createIndex(array $keys, array $options = []): void
    {
        $options['key'] = $keys;
        $options['name'] ??= implode('_', array_map(fn($k, $v) => "{$k}_{$v}", array_keys($keys), $keys));
        Db::time(fn() => Db::manager()->executeCommand(Db::name(),
            new Command(['createIndexes' => $this->name, 'indexes' => [$options]])));
    }

    private function write(BulkWrite $bulk): \MongoDB\Driver\WriteResult
    {
        try {
            return Db::time(fn() => Db::manager()->executeBulkWrite($this->ns(), $bulk));
        } catch (BulkWriteException $error) {
            foreach ($error->getWriteResult()->getWriteErrors() as $writeError) {
                if ($writeError->getCode() === 11000) {
                    throw new DuplicateKey($writeError->getMessage(), 11000, $error);
                }
            }
            throw $error;
        }
    }
}

function ensure_indexes(): void
{
    c('users')->createIndex(['email' => 1], ['unique' => true]);
    c('users')->createIndex(['firebase_uid' => 1], ['unique' => true, 'sparse' => true]);
    c('profiles')->createIndex(['user_id' => 1]);
    c('profiles')->createIndex(['viewers' => 1]);
    c('reports')->createIndex(['user_id' => 1, 'profile_id' => 1]);
    c('dose_logs')->createIndex(['user_id' => 1, 'profile_id' => 1, 'date' => 1]);
    c('medicine_supplies')->createIndex(['user_id' => 1, 'profile_id' => 1]);
    c('medicine_plans')->createIndex(['user_id' => 1, 'profile_id' => 1]);
    c('medicine_plans')->createIndex(
        ['profile_id' => 1, 'report_id' => 1, 'line_index' => 1, 'source_version' => 1],
        ['unique' => true, 'partialFilterExpression' => ['enabled' => true], 'name' => 'one_active_plan_per_verified_line'],
    );
    c('push_subscriptions')->createIndex(['profile_id' => 1, 'user_id' => 1, 'subscription.endpoint' => 1], ['unique' => true]);
    c('sessions')->createIndex(['expires_at' => 1], ['expireAfterSeconds' => 0]);
    c('push_subscriptions')->createIndex(['session_id' => 1]);
    c('push_receipts')->createIndex(['expires_at' => 1], ['expireAfterSeconds' => 0]);
    c('assistant_chats')->createIndex(['user_id' => 1, 'profile_id' => 1, 'updated_at' => -1]);
}

/** Locally, build the indexes once per database rather than on every request. */
function ensure_indexes_once(): void
{
    $marker = sys_get_temp_dir() . '/somoy-indexes-' . hash('sha256', env('MONGODB_URI') . '|' . Db::name() . '|v2');
    if (is_file($marker)) {
        return;
    }
    ensure_indexes();
    @touch($marker);
}
