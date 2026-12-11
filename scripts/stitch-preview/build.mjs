import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '../..');
const stage = join(root, '.stitch-preview');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const flags = new Set(process.argv.slice(2));
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1', NEXT_PUBLIC_ASTRODEV_PREVIEW: '1' };

function run(command, args, cwd = stage) {
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
function copy(source, destination) {
  mkdirSync(resolve(destination, '..'), { recursive: true });
  cpSync(source, destination, {
    recursive: true,
    filter: path => !['node_modules', '.next', 'dist', 'out', 'coverage', '.turbo', 'test-results', 'playwright-report'].includes(basename(path))
      && !basename(path).startsWith('.env') && !path.endsWith('.tsbuildinfo'),
  });
}

mkdirSync(stage, { recursive: true });
// Re-create only generated source inside the staging workspace; never change the real applications.
for (const path of ['apps', 'packages', 'docs', 'scripts']) {
  rmSync(join(stage, path), { recursive: true, force: true });
}
for (const path of ['apps/web', 'apps/admin', 'packages', 'docs/design-reference']) {
  copy(join(root, path), join(stage, path));
}
copy(join(here, 'overlay'), stage);
// Apply only route changes, retaining existing public source without duplicating sample records.
run('git', ['apply', '--no-index', '--directory=.stitch-preview', join(here, 'routing.patch')], root);
copy(join(here, 'scripts'), join(stage, 'scripts'));
rmSync(join(stage, 'apps/web/src/app/consultation/[id]'), { recursive: true, force: true });
copy(join(here, 'stage-package.json'), join(stage, 'package.json'));
copy(join(here, 'stage-package-lock.json'), join(stage, 'package-lock.json'));

const fingerprint = createHash('sha256').update(readFileSync(join(stage, 'package-lock.json'))).digest('hex');
const marker = join(stage, '.dependencies');
if (!existsSync(marker) || readFileSync(marker, 'utf8') !== fingerprint ||
    !existsSync(join(stage, 'node_modules/next/package.json')) ||
    !existsSync(join(stage, 'node_modules/material-symbols/material-symbols-outlined.woff2'))) {
  run(npm, ['ci', '--no-audit', '--no-fund']);
  writeFileSync(marker, fingerprint);
}
for (const app of ['web', 'admin']) {
  const fonts = join(stage, 'apps', app, 'public/fonts');
  mkdirSync(fonts, { recursive: true });
  copy(join(stage, 'node_modules/material-symbols/material-symbols-outlined.woff2'), join(fonts, 'material-symbols-outlined.woff2'));
  copy(join(stage, 'node_modules/material-symbols/LICENSE'), join(fonts, 'material-symbols-LICENSE.txt'));
  if (app === 'admin') {
    for (const font of ['epilogue-latin.woff2', 'plus-jakarta-sans-latin.woff2']) {
      copy(join(stage, 'apps/web/src/app/fonts', font), join(fonts, font));
    }
  }
}
if (flags.has('--test')) {
  run(npm, ['test']);
} else {
  run(npm, ['run', 'build']);
  run(process.execPath, ['node_modules/typescript/bin/tsc', '-p', 'scripts/stitch/tsconfig.json']);
  console.log('Stitch preview built in .stitch-preview/dist');
  if (flags.has('--serve')) run(process.execPath, [join(here, 'serve.mjs')], root);
}
