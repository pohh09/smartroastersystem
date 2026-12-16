import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../../..');

describe('P2-10: package and documentation roster spelling', () => {
  it('uses "roster" rather than "roaster" in package metadata and README prose/titles while preserving URLs', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
      name: string;
    };
    const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8')) as {
      name: string;
      packages: { ''?: { name: string } };
    };
    const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');

    expect(pkg.name).toBe('smart-roster-management-system');
    expect(lock.name).toBe('smart-roster-management-system');
    expect(lock.packages['']?.name).toBe('smart-roster-management-system');

    const readmeWithoutRepoUrl = readme.replace(/smartroastersystem/gi, '');
    expect(readmeWithoutRepoUrl.toLowerCase()).not.toContain('roaster');
  });
});
