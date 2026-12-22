import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

// The build joins every module into one scope, so a missing module or a name used twice breaks only the built file.
test('the standalone build includes every module and is valid JavaScript', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'gradebook-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const output = join(folder, 'Gradebook.html');
  execFileSync(process.execPath, [join(root, 'scripts/build.mjs'), output]);

  const html = readFileSync(output, 'utf8');
  assert.doesNotMatch(html, /\.\/(styles\.css|src\/|fonts\/)/);
  const script = html.match(/<script type="module">\n([\s\S]*?)\n<\/script>/)[1];
  assert.doesNotMatch(script, /^(import|export) /m);

  for (const file of readdirSync(join(root, 'src'))) {
    const source = readFileSync(join(root, 'src', file), 'utf8');
    for (const [, declaration] of source.matchAll(/^export ((?:function|const) \w+)/gm)) {
      assert.ok(script.includes(`\n${declaration}`) || script.startsWith(declaration), `${file}: ${declaration}`);
    }
  }

  const scriptPath = join(folder, 'script.mjs');
  writeFileSync(scriptPath, script);
  execFileSync(process.execPath, ['--check', scriptPath], { stdio: 'pipe' });
});
