import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const token = process.env.GITHUB_TOKEN;
const repository = process.env.GITHUB_REPOSITORY;
const branch = process.env.GITHUB_REF_NAME;
const filePath = 'scripts/steam-bokdol-enhancer.user.js';

if (!token || !repository || !branch) {
  throw new Error('GITHUB_TOKEN, GITHUB_REPOSITORY, and GITHUB_REF_NAME are required.');
}

const content = readFileSync(resolve(root, filePath), 'utf8');
const endpoint = `https://api.github.com/repos/${repository}/contents/${filePath}`;
const headers = {
  Authorization: `Bearer ${token}`,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'Content-Type': 'application/json'
};

const currentResponse = await fetch(`${endpoint}?ref=${encodeURIComponent(branch)}`, { headers });
if (!currentResponse.ok) {
  throw new Error(`Unable to read the current distribution file: HTTP ${currentResponse.status}`);
}
const current = await currentResponse.json();
const currentContent = Buffer.from(current.content || '', 'base64').toString('utf8');
if (currentContent === content) {
  process.stdout.write('Published userscript is already up to date.\\n');
} else {
  const updateResponse = await fetch(endpoint, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      message: 'Build userscript from ESM source',
      content: Buffer.from(content, 'utf8').toString('base64'),
      sha: current.sha,
      branch
    })
  });
  if (!updateResponse.ok) {
    const detail = await updateResponse.text();
    throw new Error(`Unable to publish generated userscript: HTTP ${updateResponse.status} ${detail}`);
  }
  const result = await updateResponse.json();
  process.stdout.write(`Published generated userscript in commit ${result.commit.sha}.\\n`);
}
