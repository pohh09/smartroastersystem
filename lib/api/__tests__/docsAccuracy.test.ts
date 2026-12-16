import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildInitialSeedData } from '@/lib/db/seedData';

const ROOT = path.resolve(__dirname, '../../..');

function countRouteFiles(dir: string): number {
  let count = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) count += countRouteFiles(full);
    else if (entry.name === 'route.ts') count++;
  }
  return count;
}

describe('P2-9: README accuracy against actual codebase', () => {
  it('README accurately matches current API route count, seed counts, and P0/P1 behavior without broken links', () => {
    const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    const seed = buildInitialSeedData();
    const routeCount = countRouteFiles(path.join(ROOT, 'app/api'));

    expect(readme).toContain(`${routeCount}\` route files`);
    expect(readme).toContain(`${seed.assignments.length}\` Active Assignments`);
    expect(readme).toContain('NEEDS_REVISION');
    expect(readme).toContain('/api/rosters/[id]/repair');
    expect(readme).toContain('compOffBalance');
    expect(readme).toContain('PREFERENCE_VIOLATION');
    expect(readme).not.toContain('32 / 32 tests passed');

    // Every relative file link inside README must exist on disk
    const links = [...readme.matchAll(/\]\(([^)#]+)(#[^)]*)?\)/g)]
      .map((m) => m[1])
      .filter((l) => !l.startsWith('http'));
    const missing = links.filter((l) => !fs.existsSync(path.join(ROOT, decodeURIComponent(l))));
    expect(missing).toEqual([]);
  });
});
