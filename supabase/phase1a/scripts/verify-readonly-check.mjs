// Self-check for verify-*.sql: fails if a verify file contains any write or DDL/DCL keyword.
// Comments and quoted literals are removed first, so text inside strings does not trigger it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PH1A = path.resolve(HERE, '..');
const FORBIDDEN = /\b(insert|update|delete|create|alter|drop|truncate|grant|revoke|call|merge|copy|do)\b/i;

function strip(sql) {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\n]*/g, ' ')
    .replace(/'(?:[^']|'')*'/g, "''")
    .replace(/"(?:[^"]|"")*"/g, '""');
}

const files = fs.readdirSync(PH1A).filter((f) => /^verify-.*\.sql$/.test(f));
let bad = 0;
for (const f of files) {
  const clean = strip(fs.readFileSync(path.join(PH1A, f), 'utf8'));
  const hit = clean.match(FORBIDDEN);
  console.log(`${f}: ${hit ? 'FAIL (found ' + hit[0] + ')' : 'PASS (read only)'}`);
  if (hit) bad++;
}
if (files.length === 0) { console.log('no verify files found'); bad++; }
process.exit(bad ? 1 : 0);
