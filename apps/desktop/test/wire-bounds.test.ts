import { expect, it } from 'vitest';
import { wireBounds } from '../src/blueprints/wire-bounds';

it('returns null for an empty or malformed path', () => {
 expect(wireBounds('')).toBeNull();
 expect(wireBounds('M')).toBeNull();
 expect(wireBounds('M 10')).toBeNull();
});

it('computes a tight padded box for a left-to-right cubic bezier', () => {
 expect(wireBounds('M 100 50 C 160 50 240 150 300 150')).toEqual({
  x: 84, y: 34, width: 232, height: 132,
 });
});

it('encloses control points that extend beyond endpoints on backward wires', () => {
 // Right-to-left wire from x=400 to x=200: classicConnectionPath places handles at 460 and 140.
 expect(wireBounds('M 400 100 C 460 100 140 200 200 200', 10)).toEqual({
  x: 130, y: 90, width: 340, height: 120,
 });
});

it('handles negative coordinates, floats, and multi-segment loop paths', () => {
 expect(wireBounds('M -10.4 -20.2 C 30.6 -20.2 30.6 -80.8 0 -80.8 C -30.6 -80.8 -30.6 -20.2 -10.4 -20.2', 16)).toEqual({
  x: -47, y: -97, width: 94, height: 93,
 });
});
