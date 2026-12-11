<?php
declare(strict_types=1);

/*
 * Create the MongoDB indexes SOMOY needs.
 *
 * The API builds them on first use locally, but skips that on Vercel so cold starts
 * stay fast. Run this once after deploying a change to the indexes:
 *
 *     php backend/scripts/create_indexes.php
 */

require dirname(__DIR__) . '/app.php';

if (Somoy\env('MONGODB_URI') === '') {
    fwrite(STDERR, "Set MONGODB_URI, for example in backend/.env\n");
    exit(1);
}
Somoy\ensure_indexes();
echo "Indexes are up to date.\n";
