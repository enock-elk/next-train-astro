/**
 * Timetable and telemetry image export.
 *
 * The live host repo ignores *.min.js. A normal git add drops
 * js/html2canvas.min.js, and every sheet download then fails to load the
 * image library. This check keeps the library, the integrity hash, the
 * local load path, and the production publish step together.
 *
 * Run: node scripts/verify-timetable-export.mjs
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const failures = [];
const assert = (cond, msg) => { if (!cond) failures.push(msg); };

const libPath = 'public/js/html2canvas.min.js';
assert(existsSync(join(ROOT, libPath)), 'the image library is in public/js');
const lib = readFileSync(join(ROOT, libPath));
const integrity = `sha384-${createHash('sha384').update(lib).digest('base64')}`;
assert(lib.length > 100000, 'the image library is the full html2canvas build');
assert(lib.toString('utf8').includes('html2canvas'), 'the image library names html2canvas');

const renderer = read('src/lib/renderer.js');
const admin = read('public/js/admin.js');
const deploy = read('.github/workflows/deploy-production.yml');
const productionBuild = read('.github/workflows/production-build.yml');
const agents = read('AGENTS.md');
const instructions = read('instructions.md');
const pkg = JSON.parse(read('package.json'));

assert(renderer.includes("const HTML2CANVAS_SRC = '/js/html2canvas.min.js'"), 'timetable download loads the image library from this site');
assert(renderer.includes(`const HTML2CANVAS_INTEGRITY = '${integrity}'`), 'timetable download checks the image library hash');
assert(renderer.includes('HTML2CANVAS_WAIT_MS = 20000'), 'timetable download stops waiting after 20 seconds');
assert(renderer.includes('freezeExportPaint'), 'timetable download freezes the sheet layout before the snapshot');
assert(renderer.includes('window.html2canvas(exportContainer'), 'timetable download draws the frozen sheet');
assert(!renderer.includes('cdnjs.cloudflare.com/ajax/libs/html2canvas'), 'timetable download does not wait on the public CDN');

const adminLoads = admin.split('/js/html2canvas.min.js').length - 1;
assert(adminLoads >= 3, 'admin image exports load the same local image library');
assert(admin.includes(integrity), 'admin image exports check the same image library hash');
assert(!admin.includes('cdnjs.cloudflare.com/ajax/libs/html2canvas'), 'admin image exports do not wait on the public CDN');

assert(deploy.includes('npm run verify:timetable-export'), 'production deploy runs the timetable export check');
assert(deploy.includes('test -f dist/js/html2canvas.min.js'), 'production deploy fails if the build dropped the image library');
assert(deploy.includes('test -f site/js/html2canvas.min.js'), 'production deploy fails if the host copy is missing the image library');
assert(deploy.includes('git add -f js/html2canvas.min.js'), 'production deploy force-adds the image library past the host *.min.js ignore');
assert(deploy.includes('git ls-files --error-unmatch js/html2canvas.min.js'), 'production deploy refuses to publish when the image library is not staged');
assert(productionBuild.includes('npm run verify:timetable-export'), 'production build runs the timetable export check');

assert(pkg.scripts['verify:timetable-export'] === 'node scripts/verify-timetable-export.mjs', 'package.json has verify:timetable-export');

for (const [name, text] of [['AGENTS.md', agents], ['instructions.md', instructions]]) {
    assert(text.includes('## Timetable export'), `${name} teaches Timetable export`);
    assert(text.includes('verify:timetable-export'), `${name} names verify:timetable-export`);
    assert(text.includes('git add -f js/html2canvas.min.js'), `${name} says the host ignore must not drop the image library`);
}

if (failures.length) {
    console.error('verify-timetable-export FAILED:');
    for (const msg of failures) console.error(' -', msg);
    process.exit(1);
}
console.log('verify-timetable-export: ok');
