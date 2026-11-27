import fs from 'fs';
import path from 'path';

const resultsPath = path.resolve('reports/results.json');
if (!fs.existsSync(resultsPath)) {
  console.error('Missing reports/results.json. Run `npm run test:e2e` first.');
  process.exit(1);
}

const data = JSON.parse(fs.readFileSync(resultsPath, 'utf-8'));
const rows = [];

function walkSuites(suite) {
  for (const spec of suite.specs || []) {
    const execs = (spec.tests || []).flatMap((t) => t.results || []).slice(0, 3);
    const statuses = [0, 1, 2].map((i) => execs[i]?.status || 'skipped');
    const passed = statuses.filter((s) => s === 'passed').length;
    const failed = statuses.filter((s) => s !== 'passed' && s !== 'skipped').length;
    const flaky = passed > 0 && failed > 0;
    const errors = execs
      .map((r) => r?.error?.message)
      .filter(Boolean)
      .join(' | ');
    rows.push({ title: spec.title, statuses, passed, failed, flaky, errors });
  }
  for (const child of suite.suites || []) walkSuites(child);
}

for (const s of data.suites || []) walkSuites(s);

const md = [
  '# Suite G: Final Playwright 3-Execution Test Report',
  '',
  '| Test Name | Exec 1 | Exec 2 | Exec 3 | Passed | Failed | Flaky | Error Details |',
  '|---|---|---|---|---|---|---|---|',
  ...rows.map(
    (r) =>
      `| ${r.title} | ${r.statuses[0]} | ${r.statuses[1]} | ${r.statuses[2]} | ${r.passed} | ${r.failed} | ${
        r.flaky ? 'YES' : 'NO'
      } | ${r.errors || '-'} |`
  ),
].join('\n');

fs.writeFileSync(path.resolve('reports/final-test-report.md'), md);
console.log('Generated reports/final-test-report.md');
