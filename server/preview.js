// A separate demo copy of the site, for looking around without touching the real data.
// Uses its own folder (data-demo/), fills it with sample teams and results the first time,
// then starts the dev server on port 3100. Delete data-demo/ to start the demo over.
//   npm run preview:demo
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.DATA_DIR = path.join(root, 'data-demo');
process.env.PORT ||= '3100';
if (!process.argv.includes('--dev')) process.argv.push('--dev');

const { getTeams } = await import('./db.js');
if (!getTeams().length) await import('./demo.js');
await import('./index.js');
