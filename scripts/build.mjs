import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const entryPath = 'src/main.js';
const parts = [
  'src/parts/00-userscript-and-styles.js',
  'src/parts/01-state-and-storage.js',
  'src/parts/02-shared-helpers-and-steam-api.js',
  'src/parts/03-metadata.js',
  'src/parts/04-image-loader.js',
  'src/parts/05-game-library.js',
  'src/parts/06-game-library-ui.js',
  'src/parts/07-backup-manager.js',
  'src/parts/08-settings-ui.js',
  'src/parts/09-observer-and-runtime-bootstrap.js'
];

function resolveEntryModules() {
  const entry = readFileSync(resolve(root, entryPath), 'utf8');
  const importPattern = /^import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];\s*$/gm;
  const imports = [...entry.matchAll(importPattern)];
  const residual = entry.replace(importPattern, '').trim();
  if (residual) throw new Error('src/main.js may contain only supported named imports and comments.');

  const modules = [];
  const exportedNames = new Set();
  for (const match of imports) {
    const requestedNames = match[1].split(',').map(value => value.trim().split(/\s+as\s+/)[0]).filter(Boolean);
    const modulePath = resolve(dirname(resolve(root, entryPath)), match[2]);
    const relativePath = relative(root, modulePath);
    if (relativePath.startsWith('..') || relativePath.split(sep).includes('..')) {
      throw new Error(`Module import escapes the repository: ${match[2]}`);
    }
    let source = readFileSync(modulePath, 'utf8');
    for (const name of requestedNames) {
      const exportPattern = new RegExp(`^export\\s+(?:(?:async\\s+)?function|const|let|class)\\s+${name}\\b`, 'm');
      if (!exportPattern.test(source)) throw new Error(`Missing export "${name}" in ${relativePath}`);
      if (exportedNames.has(name)) throw new Error(`Duplicate bundled export name: ${name}`);
      exportedNames.add(name);
    }
    source = source.replace(/^export\s+(?=(?:(?:async\s+)?function|const|let|class)\s)/gm, '');
    modules.push(`// Bundled from ${relativePath}\n${source.trim()}\n`);
  }
  if (!imports.length) throw new Error('The ESM entry manifest has no imports.');
  return modules.join('\n');
}

export function createBundle() {
  const sourceParts = parts.map(path => readFileSync(resolve(root, path), 'utf8'));
  const headerMatch = sourceParts[0].match(/^\/\/ ==UserScript==[\s\S]*?^\/\/ ==\/UserScript==\r?\n/m);
  if (!headerMatch) throw new Error('Userscript metadata block is missing.');
  const metadata = headerMatch[0];
  if (!/^\/\/ @version\s+5\.32\s*$/m.test(metadata)) {
    throw new Error('Unexpected userscript version; update the version assertion before building.');
  }

  const firstBody = sourceParts[0].slice(metadata.length);
  const wrapperPattern = /^\s*\(function\(\)\s*\{\s*'use strict';/;
  if (!wrapperPattern.test(firstBody)) throw new Error('Userscript IIFE opening is missing.');
  const runtimeStart = firstBody.replace(wrapperPattern, '');
  const modules = resolveEntryModules();
  const output = metadata +
    `(function() {\n    'use strict';\n\n${modules}\n` +
    runtimeStart +
    sourceParts.slice(1).join('');

  if (!output.startsWith('// ==UserScript==')) throw new Error('Userscript metadata must be the first content in the bundle.');
  if (!output.trimEnd().endsWith('})();')) throw new Error('The generated userscript is missing its IIFE terminator.');
  return output;
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : null;
if (invokedPath === fileURLToPath(import.meta.url)) {
  const destination = resolve(root, 'scripts/steam-bokdol-enhancer.user.js');
  mkdirSync(dirname(destination), { recursive: true });
  writeFileSync(destination, createBundle(), 'utf8');
  process.stdout.write(`Built ${destination} with the ESM entry manifest and ${parts.length} runtime fragments.\\n`);
}
