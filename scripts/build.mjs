import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const parts = [
  'src/parts/00-userscript-and-styles.js',
  'src/parts/01-state-and-storage.js',
  'src/parts/02-shared-helpers-and-steam-api.js',
  'src/parts/03-metadata-and-image-loader.js',
  'src/parts/04-library-state-and-controls.js',
  'src/parts/05-library-rendering-and-highlighting.js',
  'src/parts/06-backup-manager.js',
  'src/parts/07-settings-ui.js',
  'src/parts/08-observer-and-runtime-bootstrap.js'
];

const output = parts.map(path => readFileSync(resolve(root, path), 'utf8')).join('');
if (!output.startsWith('// ==UserScript==')) throw new Error('Userscript metadata must be the first content in the bundle.');
if (!/^\/\/ @version\s+5\.27\s*$/m.test(output)) throw new Error('Unexpected userscript version; update the version assertion before building.');
if (!output.trimEnd().endsWith('})();')) throw new Error('The generated userscript is missing its IIFE terminator.');

const destination = resolve(root, 'scripts/steam-bokdol-enhancer.user.js');
mkdirSync(dirname(destination), { recursive: true });
writeFileSync(destination, output, 'utf8');
process.stdout.write(`Built ${destination} from ${parts.length} ordered source fragments.\n`);
