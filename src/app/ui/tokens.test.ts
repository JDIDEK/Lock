// Contrôle programmé des contrastes (docs/09 §3) : chaque token de texte ou de
// contour est mesuré sur les fonds où il a le droit d'apparaître.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrast } from './tierColor';

const css = readFileSync(new URL('../../styles.css', import.meta.url), 'utf8');
const token = (name: string) => {
  const m = css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6})`, 'i'));
  if (!m?.[1]) throw new Error(`token ${name} absent`);
  return m[1];
};

const TEXT: [string, string[]][] = [
  ['ivory', ['ink', 'surface', 'raised', 'elevated']],
  ['muted', ['ink', 'surface', 'raised', 'elevated']],
  ['faint', ['ink', 'surface']],
  ['jade', ['ink', 'surface', 'raised', 'elevated']],
  ['rose', ['ink', 'surface', 'raised', 'elevated']],
  ['copper', ['ink', 'surface', 'raised', 'elevated']],
];

describe('contrastes des tokens', () => {
  for (const [fg, bgs] of TEXT)
    for (const bg of bgs)
      it(`${fg} sur ${bg} ≥ 4,5:1`, () => {
        expect(contrast(token(fg), token(bg))).toBeGreaterThanOrEqual(4.5);
      });

  for (const bg of ['ink', 'surface', 'raised'])
    it(`border-strong sur ${bg} ≥ 3:1`, () => {
      expect(contrast(token('border-strong'), token(bg))).toBeGreaterThanOrEqual(3);
    });

  it('fond de la fenêtre native = canvas', () => {
    const conf = readFileSync(
      new URL('../../../src-tauri/tauri.conf.json', import.meta.url),
      'utf8',
    );
    expect(conf.toLowerCase()).toContain(`"backgroundcolor": "${token('ink').toLowerCase()}"`);
  });
});
