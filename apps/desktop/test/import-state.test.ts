import { describe, expect, it } from 'vitest';
import { EMPTY_IMPORTS, beginImport, canStartImport, endImport, isEntityImporting } from '../src/editor/import-state';

describe('import-state', () => {
 it('tracks per-entity importing without marking unrelated entities', () => {
  expect(isEntityImporting(EMPTY_IMPORTS, 'avatar-1')).toBe(false);
  expect(canStartImport(EMPTY_IMPORTS, 'avatar-1')).toBe(true);

  const active = beginImport(EMPTY_IMPORTS, 'avatar-1');
  expect(isEntityImporting(active, 'avatar-1')).toBe(true);
  expect(isEntityImporting(active, 'avatar-2')).toBe(false);
  expect(active.dialogOpen).toBe(true);
  expect(canStartImport(active, 'avatar-1')).toBe(false);
  expect(canStartImport(active, 'avatar-2')).toBe(false);

  const done = endImport(active, 'avatar-1');
  expect(isEntityImporting(done, 'avatar-1')).toBe(false);
  expect(done.dialogOpen).toBe(false);
  expect(canStartImport(done, 'avatar-2')).toBe(true);
 });

 it('does not mutate previous tracker snapshots', () => {
  const first = beginImport(EMPTY_IMPORTS, 'prop-1');
  const cleared = endImport(first, 'prop-1');
  expect(isEntityImporting(first, 'prop-1')).toBe(true);
  expect(isEntityImporting(cleared, 'prop-1')).toBe(false);
 });
});
