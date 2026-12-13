import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  isValidBump,
  parseChangelog,
  parseVersion,
  validateChangelog,
  validateRelease
} from '../scripts/check-release.js';
import { APP_VERSION } from '../server/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const changelog = (...entries) =>
  ['# Changelog', '', ...entries.flatMap(([v, date, body = '### Fixed\n- Bir düzeltme.']) => [`## [${v}] - ${date}`, '', body, ''])].join('\n');

describe('Release rules: versions and the CHANGELOG (scripts/check-release.js)', () => {
  it('parses MAJOR.MINOR.PATCH (with or without v)', () => {
    assert.deepEqual(parseVersion('1.2.3'), [1, 2, 3]);
    assert.deepEqual(parseVersion('v10.0.7'), [10, 0, 7]);
    for (const bad of ['1.2', '1.2.3.4', '01.2.3', 'a.b.c', '', null]) {
      assert.equal(parseVersion(bad), null, String(bad));
    }
  });

  it('accepts exactly one step: patch +1, minor +1 (patch 0) or major +1 (minor/patch 0)', () => {
    assert.equal(isValidBump('1.2.3', '1.2.4'), true);
    assert.equal(isValidBump('1.2.3', '1.3.0'), true);
    assert.equal(isValidBump('1.2.3', '2.0.0'), true);
    assert.equal(isValidBump('1.2.3', '1.2.3'), false, 'no bump');
    assert.equal(isValidBump('1.2.3', '1.2.5'), false, 'skipped a patch');
    assert.equal(isValidBump('1.2.3', '1.3.1'), false, 'minor bump keeps patch');
    assert.equal(isValidBump('1.2.3', '2.1.0'), false, 'major bump keeps minor');
    assert.equal(isValidBump('1.2.3', '1.2.2'), false, 'going back');
  });

  it('reads version headings, dates and whether each entry has content', () => {
    const parsed = parseChangelog(changelog(['1.1.0', '2026-12-12'], ['1.0.0', '2026-12-11']));
    assert.deepEqual(
      parsed.entries.map((e) => [e.version, e.date, e.hasContent]),
      [
        ['1.1.0', '2026-12-12', true],
        ['1.0.0', '2026-12-11', true]
      ]
    );
    assert.equal(parsed.unreleasedHasContent, false);
  });

  it('a valid CHANGELOG matches package.json and steps one version at a time', () => {
    const text = changelog(['1.3.0', '2026-12-13'], ['1.2.1', '2026-12-12'], ['1.2.0', '2026-12-11']);
    assert.deepEqual(validateChangelog(text, '1.3.0'), []);
  });

  it('rejects every way of skipping the rules', () => {
    const ok = [['1.2.1', '2026-12-12'], ['1.2.0', '2026-12-11']];
    const errors = (text, version = '1.2.1') => validateChangelog(text, version).join('\n');
    assert.match(errors(changelog(...ok), '1.2.2'), /package\.json/, 'version not written to the CHANGELOG');
    assert.match(
      errors(`# Changelog\n\n## [Unreleased]\n\n### Fixed\n- unutulan\n\n${changelog(...ok)}`),
      /Unreleased/,
      'changes parked under Unreleased'
    );
    assert.match(errors(changelog(['1.2.3', '2026-12-12'], ['1.2.0', '2026-12-11']), '1.2.3'), /1\.2\.0 → 1\.2\.3/);
    assert.match(errors(changelog(['1.2.1', '12.12.2026'], ['1.2.0', '2026-12-11'])), /tarih/);
    assert.match(errors(changelog(['1.2.1', '2026-12-12', ''], ['1.2.0', '2026-12-11'])), /boş/);
    assert.match(errors(changelog(['1.2.0', '2026-12-12'], ['1.2.1', '2026-12-11']), '1.2.0'), /1\.2\.1 → 1\.2\.0/);
    assert.match(errors('# Changelog\n'), /sürüm başlığı/);
  });

  it('a PR must raise the version over the base branch (one step per CHANGELOG entry)', () => {
    const text = changelog(['1.2.1', '2026-12-12'], ['1.2.0', '2026-12-11']);
    assert.deepEqual(validateRelease({ changelog: text, version: '1.2.1', lockVersion: '1.2.1', baseVersion: '1.2.0' }), []);
    assert.match(
      validateRelease({ changelog: text, version: '1.2.1', lockVersion: '1.2.1', baseVersion: '1.2.1' }).join('\n'),
      /artırılmamış/
    );
    assert.match(
      validateRelease({ changelog: text, version: '1.2.1', lockVersion: '1.2.0', baseVersion: '1.2.0' }).join('\n'),
      /package-lock\.json/
    );
    // The base version must stay in the CHANGELOG (no rewritten history).
    assert.match(
      validateRelease({ changelog: text, version: '1.2.1', lockVersion: '1.2.1', baseVersion: '1.1.9' }).join('\n'),
      /silinmez/
    );
    // Several documented steps at once are fine when each one is valid.
    const chain = changelog(['1.3.0', '2026-12-13'], ['1.2.1', '2026-12-12'], ['1.2.0', '2026-12-11']);
    assert.deepEqual(validateRelease({ changelog: chain, version: '1.3.0', lockVersion: '1.3.0', baseVersion: '1.2.0' }), []);
  });

  it('this repository follows the rules (CHANGELOG, package.json, package-lock.json, server)', () => {
    const pkg = JSON.parse(read('package.json'));
    const lock = JSON.parse(read('package-lock.json'));
    assert.deepEqual(
      validateRelease({ changelog: read('CHANGELOG.md'), version: pkg.version, lockVersion: lock.version }),
      []
    );
    assert.equal(lock.packages[''].version, pkg.version, 'package-lock.json packages[""].version');
    assert.equal(APP_VERSION, pkg.version, '/api/health and the start banner show package.json');
  });
});
