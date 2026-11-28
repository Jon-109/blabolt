import { readFileSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import { ESLint } from 'eslint';

const baselinePath = new URL('../lint-baseline.json', import.meta.url);
const writeBaseline = process.argv.includes('--write-baseline');

function keyFor(filePath, ruleId) {
  return `${relative(process.cwd(), filePath)}::${ruleId ?? 'fatal'}`;
}

function aggregate(results) {
  const counts = {};
  let errors = 0;
  let warnings = 0;
  for (const result of results) {
    for (const message of result.messages) {
      const key = keyFor(result.filePath, message.ruleId);
      counts[key] = (counts[key] ?? 0) + 1;
      if (message.severity === 2) errors += 1;
      else warnings += 1;
    }
  }
  return { counts, errors, warnings, total: errors + warnings };
}

const eslint = new ESLint();
const results = await eslint.lintFiles(['.']);
const current = aggregate(results);

if (writeBaseline) {
  writeFileSync(baselinePath, `${JSON.stringify(current.counts, null, 2)}\n`);
  console.log(`Wrote lint baseline with ${current.total} problems (${current.errors} errors, ${current.warnings} warnings).`);
  process.exit(0);
}

let baseline;
try {
  baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
} catch {
  console.error('Missing lint-baseline.json. Run npm run lint:baseline -- --write-baseline to create it intentionally.');
  process.exit(1);
}

const increases = [];
for (const [key, count] of Object.entries(current.counts)) {
  const allowed = baseline[key] ?? 0;
  if (count > allowed) {
    increases.push({ key, count, allowed, added: count - allowed });
  }
}

if (increases.length > 0) {
  console.error('Lint baseline failed: new lint problems were introduced.');
  for (const increase of increases.sort((a, b) => b.added - a.added).slice(0, 30)) {
    console.error(`  +${increase.added} ${increase.key} (${increase.count} current, ${increase.allowed} baseline)`);
  }
  console.error('Fix the new problems or intentionally regenerate the baseline after review.');
  process.exit(1);
}

console.log(`Lint baseline passed: ${current.total} accepted legacy problems (${current.errors} errors, ${current.warnings} warnings); no new lint growth detected.`);
