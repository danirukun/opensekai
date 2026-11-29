import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_IMPORTS, beginImport, canStartImport, endImport, isEntityImporting } from '../src/editor/import-state';

describe('import-state', () => {
 it('tracks per-entity importing without marking unrelated entities', () => {
  assert.equal(isEntityImporting(EMPTY_IMPORTS, 'avatar-1'), false);
  assert.equal(canStartImport(EMPTY_IMPORTS, 'avatar-1'), true);

  const active = beginImport(EMPTY_IMPORTS, 'avatar-1');
  assert.equal(isEntityImporting(active, 'avatar-1'), true);
  assert.equal(isEntityImporting(active, 'avatar-2'), false);
  assert.equal(active.dialogOpen, true);
  assert.equal(canStartImport(active, 'avatar-1'), false);
  assert.equal(canStartImport(active, 'avatar-2'), false);

  const done = endImport(active, 'avatar-1');
  assert.equal(isEntityImporting(done, 'avatar-1'), false);
  assert.equal(done.dialogOpen, false);
  assert.equal(canStartImport(done, 'avatar-2'), true);
 });

 it('does not mutate previous tracker snapshots', () => {
  const first = beginImport(EMPTY_IMPORTS, 'prop-1');
  const cleared = endImport(first, 'prop-1');
  assert.equal(isEntityImporting(first, 'prop-1'), true);
  assert.equal(isEntityImporting(cleared, 'prop-1'), false);
 });
});
