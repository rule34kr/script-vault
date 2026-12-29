import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const entryPath = 'src/main.js';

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
      throw new Error('Module import escapes the repository: ' + match[2]);
    }
    let source = readFileSync(modulePath, 'utf8');
    for (const name of requestedNames) {
      const exportPattern = new RegExp('^export\\s+(?:(?:async\\s+)?function|const|let|class)\\s+' + name + '\\b', 'm');
      if (!exportPattern.test(source)) throw new Error('Missing export "' + name + '" in ' + relativePath);
      if (exportedNames.has(name)) throw new Error('Duplicate bundled export name: ' + name);
      exportedNames.add(name);
    }
    source = source.replace(/^export\s+(?=(?:(?:async\s+)?function|const|let|class)\s)/gm, '');
    modules.push('// Bundled from ' + relativePath + '\n' + source.trim() + '\n');
  }
  if (!imports.length) throw new Error('The ESM entry manifest has no imports.');
  if (!exportedNames.has('startRuntime')) throw new Error('The ESM entry must import startRuntime.');
  return modules.join('\n');
}

export function createBundle() {
  const metadata = readFileSync(resolve(root, 'src/userscript-header.txt'), 'utf8');
  if (!/^\/\/ @version\s+5\.46\s*$/m.test(metadata)) {
    throw new Error('Unexpected userscript version; update the version assertion before building.');
  }
  if (!metadata.startsWith('// ==UserScript==') || !metadata.includes('// ==/UserScript==')) {
    throw new Error('Userscript metadata block is missing or malformed.');
  }
  const modules = resolveEntryModules();
  const output = metadata + '(function() {\n    \'use strict\';\n\n' + modules + '\nstartRuntime();\n})();\n';
  if (!output.startsWith('// ==UserScript==')) throw new Error('Userscript metadata must be the first content in the bundle.');
  if (!output.trimEnd().endsWith('})();')) throw new Error('The generated userscript is missing its IIFE terminator.');
  return output;
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : null;
if (invokedPath === fileURLToPath(import.meta.url)) {
  const destination = resolve(root, 'scripts/steam-bokdol-enhancer.user.js');
  mkdirSync(dirname(destination), { recursive: true });
  writeFileSync(destination, createBundle(), 'utf8');
  process.stdout.write('Built ' + destination + ' from native ESM modules.\n');
}
