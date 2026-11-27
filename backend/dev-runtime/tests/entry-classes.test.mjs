import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Entry scripts are not covered by PHPUnit: every application class they name must exist, so a
// mangled namespace (for example `AppHttpFoo::bar`) fails here instead of as a 503 in production.
const backend = fileURLToPath(new URL('../../', import.meta.url));
for (const entry of ['dev-runtime/router.php', 'public/index.php']) {
  test(`${entry} names only existing App classes`, () => {
    const source = readFileSync(backend + entry, 'utf8');
    assert.doesNotMatch(source, /(?<![\\\w])App[A-Z]\w*::/, 'namespace separators missing');
    for (const [, name] of source.matchAll(/\\App\\([A-Za-z\\]+)(?:::|\(|\s)/g)) {
      assert.ok(existsSync(`${backend}app/${name.replaceAll('\\', '/')}.php`), `missing class App\\${name}`);
    }
  });
}
