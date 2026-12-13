#!/usr/bin/env node
/**
 * Release rules (AGENTS.md §2.4): every PR adds its own CHANGELOG entry and
 * raises the version by exactly one step.
 *
 *   PATCH (1.2.3 → 1.2.4): fixes and small updates
 *   MINOR (1.2.3 → 1.3.0): medium-sized updates (new features), patch → 0
 *   MAJOR (1.2.3 → 2.0.0): big updates, minor and patch → 0
 *
 * Usage:
 *   node scripts/check-release.js              # CHANGELOG ↔ package.json ↔ package-lock.json
 *   node scripts/check-release.js origin/main  # + the version was raised over that branch
 *
 * Pure helpers are exported for tests/release.test.js; importing has no side effects.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERSION_RE = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HEADING_RE = /^## \[([^\]]+)\](?:\s+-\s+(.+?))?\s*$/;

/** `"1.2.3"` → `[1, 2, 3]`; anything else → null. */
export function parseVersion(value) {
  const match = typeof value === 'string' ? VERSION_RE.exec(value.trim()) : null;
  return match ? match.slice(1, 4).map(Number) : null;
}

/** True when `next` is exactly one patch, minor or major step above `prev`. */
export function isValidBump(prev, next) {
  const a = parseVersion(prev);
  const b = parseVersion(next);
  if (!a || !b) return false;
  const [ma, mi, pa] = a;
  const [mb, nb, pb] = b;
  return (
    (mb === ma && nb === mi && pb === pa + 1) ||
    (mb === ma && nb === mi + 1 && pb === 0) ||
    (mb === ma + 1 && nb === 0 && pb === 0)
  );
}

/** Version headings (`## [1.2.3] - 2026-12-13`) in file order, newest first. */
export function parseChangelog(text) {
  const entries = [];
  let unreleasedHasContent = false;
  let current = null;
  for (const line of String(text || '').split(/\r?\n/)) {
    const heading = HEADING_RE.exec(line);
    if (heading) {
      if (heading[1].toLowerCase() === 'unreleased') {
        current = { unreleased: true };
      } else {
        current = { version: heading[1], date: heading[2] || null, hasContent: false };
        entries.push(current);
      }
      continue;
    }
    if (line.startsWith('## ')) {
      current = null;
      continue;
    }
    if (!current || !line.trim()) continue;
    if (current.unreleased) unreleasedHasContent = true;
    else current.hasContent = true;
  }
  return { entries, unreleasedHasContent };
}

/** Problems with the CHANGELOG for `version` (package.json); empty when it is fine. */
export function validateChangelog(text, version) {
  const errors = [];
  const { entries, unreleasedHasContent } = parseChangelog(text);
  if (entries.length === 0) {
    return ['CHANGELOG.md içinde hiç sürüm başlığı yok (beklenen: "## [1.2.3] - YYYY-AA-GG").'];
  }
  if (unreleasedHasContent) {
    errors.push('CHANGELOG.md: [Unreleased] altında değişiklik var. Her PR kendi sürüm başlığını açar ("## [x.y.z] - YYYY-AA-GG").');
  }
  if (entries[0].version !== version) {
    errors.push(`CHANGELOG.md en üstteki sürüm ${entries[0].version}, package.json ${version}: ikisi aynı olmalı.`);
  }
  for (const entry of entries) {
    if (!parseVersion(entry.version)) errors.push(`CHANGELOG.md: "${entry.version}" geçerli bir MAJOR.MINOR.PATCH sürümü değil.`);
    if (!entry.date || !DATE_RE.test(entry.date)) {
      errors.push(`CHANGELOG.md ${entry.version}: tarih "YYYY-AA-GG" biçiminde olmalı ("## [${entry.version}] - 2026-12-13").`);
    }
    if (!entry.hasContent) errors.push(`CHANGELOG.md ${entry.version}: sürüm bölümü boş; yapılan değişiklikleri yazın.`);
  }
  for (let i = 0; i + 1 < entries.length; i += 1) {
    const newer = entries[i].version;
    const older = entries[i + 1].version;
    if (!isValidBump(older, newer)) {
      errors.push(
        `CHANGELOG.md: ${older} → ${newer} geçerli bir sürüm artışı değil (yalnızca PATCH +1, MINOR +1 ve PATCH 0, ya da MAJOR +1 ve 0.0).`
      );
    }
  }
  return errors;
}

/**
 * Everything a PR has to satisfy. `baseVersion` is package.json's version
 * on the target branch (omit it to check the files on their own).
 */
export function validateRelease({ changelog, version, lockVersion, baseVersion } = {}) {
  const errors = [];
  if (!parseVersion(version)) errors.push(`package.json sürümü "${version}" geçerli bir MAJOR.MINOR.PATCH sürümü değil.`);
  errors.push(...validateChangelog(changelog, version));
  if (lockVersion !== undefined && lockVersion !== version) {
    errors.push(`package-lock.json sürümü (${lockVersion}) package.json (${version}) ile aynı değil: "npm version X.Y.Z --no-git-tag-version" ile birlikte güncelleyin.`);
  }
  if (baseVersion !== undefined) {
    // Normally the PR adds one entry: base → version is one step. The
    // entries in between (if any) are already checked step by step above.
    const versions = parseChangelog(changelog).entries.map((e) => e.version);
    if (baseVersion === version) {
      errors.push(
        `Sürüm artırılmamış: ana dal da ${version}. Her PR sürümü bir adım artırır (fix: PATCH, orta güncelleme: MINOR, büyük güncelleme: MAJOR).`
      );
    } else if (!versions.includes(baseVersion)) {
      errors.push(`Ana daldaki sürüm (${baseVersion}) CHANGELOG.md içinde yok: eski sürüm başlıkları silinmez ve değiştirilmez.`);
    } else if (versions.indexOf(baseVersion) < versions.indexOf(version)) {
      errors.push(`${baseVersion} → ${version}: sürüm ana daldakinden düşük olamaz.`);
    }
  }
  return errors;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(path.join(ROOT_DIR, file), 'utf8'));
}

function main(argv) {
  const baseRef = argv[0];
  const pkg = readJson('package.json');
  const lock = readJson('package-lock.json');
  let baseVersion;
  if (baseRef) {
    const basePkg = execFileSync('git', ['show', `${baseRef}:package.json`], { cwd: ROOT_DIR, encoding: 'utf8' });
    baseVersion = JSON.parse(basePkg).version;
  }
  const errors = validateRelease({
    changelog: fs.readFileSync(path.join(ROOT_DIR, 'CHANGELOG.md'), 'utf8'),
    version: pkg.version,
    lockVersion: lock.version,
    baseVersion
  });
  if (errors.length > 0) {
    console.error('Sürüm / CHANGELOG kuralı ihlal edildi (AGENTS.md §2.4):');
    for (const error of errors) console.error(`  ✗ ${error}`);
    process.exit(1);
  }
  console.log(`✓ v${pkg.version}: CHANGELOG, package.json ve package-lock.json uyumlu${baseVersion ? ` (ana dal ${baseVersion} → ${pkg.version})` : ''}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2));
}
