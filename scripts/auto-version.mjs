// Calcul SemVer (majeur / mineur / patch) et mise à jour synchronisée des fichiers
// de version pour le workflow de tag automatique sur merge de PR vers main.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)$/;

/**
 * Analyse une version SemVer stricte (`X.Y.Z` ou `vX.Y.Z`).
 * @param {string} raw
 * @returns {[number, number, number] | null}
 */
export function parseSemver(raw) {
  const m = SEMVER_RE.exec(raw.trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/**
 * Retourne la plus haute des deux versions SemVer (chaîne sans préfixe `v`).
 * @param {string} a
 * @param {string | null | undefined} b
 * @returns {string}
 */
export function maxSemver(a, b) {
  const pa = parseSemver(a);
  if (!pa) throw new Error(`Version SemVer invalide : ${a}`);
  const pb = b ? parseSemver(b) : null;
  if (!pb) return pa.join('.');
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return (pa[i] > pb[i] ? pa : pb).join('.');
  }
  return pa.join('.');
}

/**
 * Incrémente une version SemVer selon le niveau demandé.
 * @param {string} current
 * @param {'major' | 'minor' | 'patch'} level
 * @returns {string}
 */
export function bumpSemver(current, level) {
  const parsed = parseSemver(current);
  if (!parsed) throw new Error(`Version SemVer invalide : ${current}`);
  const [major, minor, patch] = parsed;
  if (level === 'major') return `${major + 1}.0.0`;
  if (level === 'minor') return `${major}.${minor + 1}.0`;
  if (level === 'patch') return `${major}.${minor}.${patch + 1}`;
  throw new Error(`Niveau inconnu : ${level}`);
}

/**
 * Détermine le niveau d'incrément à partir des labels de la PR, puis en secours
 * depuis le titre, le corps et le nom de branche.
 * Priorité labels : `skip-release` > `major` > `minor` > `patch`.
 * @param {{ labels?: string[], title?: string, body?: string, branch?: string }} pr
 * @returns {'major' | 'minor' | 'patch' | 'skip'}
 */
export function decideBump({ labels = [], title = '', body = '', branch = '' }) {
  const set = new Set(labels.map((l) => l.trim().toLowerCase()).filter(Boolean));
  if (set.has('skip-release') || set.has('no-release')) return 'skip';
  if (set.has('major') || set.has('breaking')) return 'major';
  if (set.has('minor')) return 'minor';
  if (set.has('patch')) return 'patch';

  const cleanTitle = title.trim();
  const cleanBody = body.trim();
  const cleanBranch = branch.trim();

  if (
    /^[a-z]+(\([^)]+\))?!:/i.test(cleanTitle) ||
    /\bBREAKING[ -]CHANGE\b/i.test(cleanTitle) ||
    /\bBREAKING[ -]CHANGE\b/i.test(cleanBody)
  ) {
    return 'major';
  }
  if (/^feat(\([^)]+\))?:/i.test(cleanTitle) || /^(feat|feature)\//i.test(cleanBranch)) {
    return 'minor';
  }
  return 'patch';
}

/**
 * Met à jour `version` dans package.json, tauri.conf.json, Cargo.toml et Cargo.lock
 * sans altérer le formatage (pour rester compatible avec Biome).
 * @param {string} rootDir
 * @param {'major' | 'minor' | 'patch'} level
 * @param {string | null} [latestTag]
 * @returns {{ previous: string, next: string, tag: string }}
 */
export function applyVersion(rootDir, level, latestTag = null) {
  const tauriConfPath = join(rootDir, 'src-tauri', 'tauri.conf.json');
  const pkgPath = join(rootDir, 'package.json');
  const cargoTomlPath = join(rootDir, 'src-tauri', 'Cargo.toml');
  const cargoLockPath = join(rootDir, 'src-tauri', 'Cargo.lock');

  const tauriConfRaw = readFileSync(tauriConfPath, 'utf8');
  const tauriVersion = JSON.parse(tauriConfRaw).version;
  const base = maxSemver(tauriVersion, latestTag);
  const next = bumpSemver(base, level);

  // Remplacement ciblé de la première propriété `"version": "..."` de niveau racine.
  const replaceJsonVersion = (raw, fileLabel) => {
    const updated = raw.replace(/^(\s*"version":\s*)"[^"]+"/m, `$1"${next}"`);
    if (updated === raw) throw new Error(`Champ "version" introuvable dans ${fileLabel}`);
    return updated;
  };

  writeFileSync(tauriConfPath, replaceJsonVersion(tauriConfRaw, 'src-tauri/tauri.conf.json'));

  const pkgRaw = readFileSync(pkgPath, 'utf8');
  writeFileSync(pkgPath, replaceJsonVersion(pkgRaw, 'package.json'));

  const cargoTomlRaw = readFileSync(cargoTomlPath, 'utf8');
  const cargoTomlUpdated = cargoTomlRaw.replace(
    /(\[package\][\s\S]*?^version\s*=\s*)"[^"]+"/m,
    `$1"${next}"`,
  );
  if (cargoTomlUpdated === cargoTomlRaw) {
    throw new Error('Champ version introuvable dans [package] de src-tauri/Cargo.toml');
  }
  writeFileSync(cargoTomlPath, cargoTomlUpdated);

  if (existsSync(cargoLockPath)) {
    const cargoLockRaw = readFileSync(cargoLockPath, 'utf8');
    const cargoLockUpdated = cargoLockRaw.replace(
      /(name = "lockiq"\r?\nversion = )"[^"]+"/,
      `$1"${next}"`,
    );
    if (cargoLockUpdated !== cargoLockRaw) {
      writeFileSync(cargoLockPath, cargoLockUpdated);
    }
  }

  return { previous: base, next, tag: `v${next}` };
}

function parseLabelsEnv(raw) {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      // repli sur séparation par virgules
    }
  }
  return trimmed.split(',');
}

function main(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === 'decide') {
    const level = decideBump({
      labels: parseLabelsEnv(process.env.PR_LABELS ?? ''),
      title: process.env.PR_TITLE ?? '',
      body: process.env.PR_BODY ?? '',
      branch: process.env.PR_BRANCH ?? '',
    });
    process.stdout.write(`${level}\n`);
    return;
  }

  if (cmd === 'bump') {
    const level = rest[0];
    if (level !== 'major' && level !== 'minor' && level !== 'patch') {
      throw new Error(
        `Usage: auto-version.mjs bump <major|minor|patch> [--root DIR] [--latest-tag TAG]`,
      );
    }
    let root = process.cwd();
    let latestTag = null;
    for (let i = 1; i < rest.length; i++) {
      if (rest[i] === '--root' && rest[i + 1]) root = rest[++i];
      else if (rest[i] === '--latest-tag' && rest[i + 1]) latestTag = rest[++i];
    }
    const result = applyVersion(root, level, latestTag);
    process.stdout.write(`${JSON.stringify(result)}\n`);
    return;
  }

  throw new Error('Usage: auto-version.mjs <decide|bump> ...');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2));
}
