import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SCRIPT = resolve('scripts/auto-version.mjs');

function runDecide(env: Record<string, string>): string {
  return execFileSync(process.execPath, [SCRIPT, 'decide'], {
    env: { ...process.env, PR_LABELS: '', PR_TITLE: '', PR_BODY: '', PR_BRANCH: '', ...env },
    encoding: 'utf8',
  }).trim();
}

function runBump(level: 'major' | 'minor' | 'patch', root: string, latestTag?: string) {
  const args = [SCRIPT, 'bump', level, '--root', root];
  if (latestTag) args.push('--latest-tag', latestTag);
  const out = execFileSync(process.execPath, args, { encoding: 'utf8' }).trim();
  return JSON.parse(out) as { previous: string; next: string; tag: string };
}

describe('auto-version.mjs', () => {
  it('respecte la priorité des labels GitHub (skip-release > major > minor > patch)', () => {
    expect(runDecide({ PR_LABELS: '["skip-release","major"]', PR_TITLE: 'feat!: boom' })).toBe(
      'skip',
    );
    expect(runDecide({ PR_LABELS: '["major","minor"]', PR_TITLE: 'fix: bug' })).toBe('major');
    expect(runDecide({ PR_LABELS: '["minor","patch"]', PR_TITLE: 'fix: bug' })).toBe('minor');
    expect(runDecide({ PR_LABELS: '["patch"]', PR_TITLE: 'feat: feature' })).toBe('patch');
  });

  it('détecte automatiquement major / minor / patch sans label explicite', () => {
    expect(runDecide({ PR_TITLE: 'feat!: refonte API' })).toBe('major');
    expect(runDecide({ PR_TITLE: 'refactor(db): migration', PR_BODY: 'BREAKING CHANGE: v2' })).toBe(
      'major',
    );
    expect(runDecide({ PR_TITLE: 'feat(ui): dossier héros' })).toBe('minor');
    expect(runDecide({ PR_TITLE: 'Refonte UX', PR_BRANCH: 'feat/deep-ux-design-upgrade' })).toBe(
      'minor',
    );
    expect(runDecide({ PR_TITLE: 'Correction bug affichage', PR_BRANCH: 'fix/badge' })).toBe(
      'patch',
    );
  });

  it('incrémente de manière synchronisée package.json, tauri.conf.json, Cargo.toml et Cargo.lock', () => {
    const dir = mkdtempSync(join(tmpdir(), 'lockiq-ver-'));
    try {
      mkdirSync(join(dir, 'src-tauri'), { recursive: true });
      writeFileSync(join(dir, 'package.json'), '{\n  "name": "lockiq",\n  "version": "0.1.0"\n}\n');
      writeFileSync(
        join(dir, 'src-tauri', 'tauri.conf.json'),
        '{\n  "productName": "LockIQ",\n  "version": "0.1.0",\n  "bundle": { "targets": ["nsis"] }\n}\n',
      );
      writeFileSync(
        join(dir, 'src-tauri', 'Cargo.toml'),
        '[package]\nname = "lockiq"\nversion = "0.1.0"\n\n[dependencies]\nserde = "1.0.0"\n',
      );
      writeFileSync(
        join(dir, 'src-tauri', 'Cargo.lock'),
        '[[package]]\nname = "other"\nversion = "0.1.0"\n\n[[package]]\nname = "lockiq"\nversion = "0.1.0"\n',
      );

      // Si un tag plus récent existe déjà, l'incrément part de ce tag.
      const res = runBump('minor', dir, 'v0.1.4');
      expect(res).toEqual({ previous: '0.1.4', next: '0.2.0', tag: 'v0.2.0' });

      expect(readFileSync(join(dir, 'package.json'), 'utf8')).toContain('"version": "0.2.0"');
      expect(readFileSync(join(dir, 'src-tauri', 'tauri.conf.json'), 'utf8')).toContain(
        '"version": "0.2.0"',
      );
      expect(readFileSync(join(dir, 'src-tauri', 'tauri.conf.json'), 'utf8')).toContain(
        '"targets": ["nsis"]',
      );
      const cargo = readFileSync(join(dir, 'src-tauri', 'Cargo.toml'), 'utf8');
      expect(cargo).toContain('version = "0.2.0"');
      expect(cargo).toContain('serde = "1.0.0"');

      const lock = readFileSync(join(dir, 'src-tauri', 'Cargo.lock'), 'utf8');
      expect(lock).toContain('name = "other"\nversion = "0.1.0"');
      expect(lock).toContain('name = "lockiq"\nversion = "0.2.0"');

      const resMajor = runBump('major', dir);
      expect(resMajor).toEqual({ previous: '0.2.0', next: '1.0.0', tag: 'v1.0.0' });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
