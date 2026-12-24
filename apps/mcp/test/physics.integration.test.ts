import { expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const connect = async () => {
 const transport = new StdioClientTransport({ command: process.execPath, args: ['--import', 'tsx', 'apps/mcp/test/session-fixture.ts'], stderr: 'pipe' });
 const client = new Client({ name: 'opensekai-test', version: '0.1.0' });
 await client.connect(transport);
 const call = async (name: string, args: Record<string, unknown>) => (await client.callTool({ name, arguments: args })).structuredContent as { ok: boolean; data?: any; error?: any };
 const patch = (expectedRevision: number, operations: unknown[]) => call('scene_patch', { sceneId: 'scene_smoke', expectedRevision, operations });
 const entity = async (id: string) => (await call('scene_inspect', { sceneId: 'scene_smoke' })).data.entities.find((e: { id: string }) => e.id === id);
 return { client, call, patch, entity };
};
const group = { body: 'dynamic', shape: 'sphere', mass: 2, bounce: 0.4, friction: 0.6 };
const character = { collide: false, reaction: 1.5 };

// Real MCP stdio process and real session: physics_probe reads the session on the same route as the editor (physics slice 2 R26).
it('physics_probe returns the result of a session without a stage', async () => {
 const { client, call } = await connect();
 try {
  const description = (await client.listTools()).tools.find(tool => tool.name === 'physics_probe')?.description;
  expect(description).toMatch(/engine.*off, loading, ready, failed, stopped.*skipped/s);
  expect(await call('physics_probe', {})).toStrictEqual({ ok: true, data: { engine: 'off', error: null, loadMs: null, props: 0, characterBodies: 0, reacting: [], steps: 0, stageMs: null, resets: 0, skipped: [] } });
  expect((await client.callTool({ name: 'physics_probe', arguments: { sourceId: 'phone' } })).isError).toBe(true);
 } finally { await client.close(); }
}, 15000);

// The physics groups go through scene_patch, the same validated route as the editor (physics slice 2 R1 to R3).
it('sets, validates, and removes the physics groups through scene_patch', async () => {
 const { client, patch, entity } = await connect();
 try {
  const description = (await client.listTools()).tools.find(tool => tool.name === 'scene_patch')?.description;
  expect(description).toMatch(/setMeshPhysics.*mass 0\.01 to 1000.*null removes the group.*at most 16 physical props/s);
  expect(description).toMatch(/setAvatarPhysics.*reaction 0 to 2.*null removes the group/s);
  expect(await patch(0, [{ kind: 'setMeshPhysics', entityId: 'marker', physics: group }, { kind: 'setAvatarPhysics', entityId: 'performer', physics: character }])).toMatchObject({ ok: true, data: { revision: 1 } });
  expect(await entity('marker')).toMatchObject({ physics: group });
  expect(await entity('performer')).toMatchObject({ physics: character });
  const outOfRange = await client.callTool({ name: 'scene_patch', arguments: { sceneId: 'scene_smoke', expectedRevision: 1, operations: [{ kind: 'setMeshPhysics', entityId: 'marker', physics: { ...group, mass: 0 } }] } });
  expect(outOfRange.isError).toBe(true);
  expect(JSON.stringify(outOfRange.content)).toMatch(/operations\.0\.physics\.mass: Too small: expected number to be >=0\.01/);
  expect(await patch(1, [{ kind: 'setMeshPhysics', entityId: 'performer', physics: group }])).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT', message: 'Entity is not a prop' } });
  expect(await patch(1, [{ kind: 'setAvatarPhysics', entityId: 'marker', physics: character }])).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT', message: 'Entity is not an avatar' } });
  expect(await patch(1, [{ kind: 'setMeshPhysics', entityId: 'marker', physics: null }, { kind: 'setAvatarPhysics', entityId: 'performer', physics: null }])).toMatchObject({ ok: true, data: { revision: 2 } });
  expect(await entity('marker')).not.toHaveProperty('physics');
  expect(await entity('performer')).not.toHaveProperty('physics');
 } finally { await client.close(); }
}, 15000);

it('refuses a 17th physical prop through scene_patch with the limit message', async () => {
 const { client, patch } = await connect();
 const prop = (id: string) => ({ kind: 'createEntity', entity: { id, name: id, visible: true, transform: { position: [0, 1, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] }, kind: 'mesh', source: { kind: 'box' }, physics: group } });
 try {
  expect(await patch(0, Array.from({ length: 16 }, (_, i) => prop(`physical_${i}`)))).toMatchObject({ ok: true, data: { revision: 1 } });
  expect(await patch(1, [prop('extra')])).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT', message: 'Too many physical props' } });
  expect(await patch(1, [{ kind: 'setMeshPhysics', entityId: 'marker', physics: group }])).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT', message: 'Too many physical props' } });
 } finally { await client.close(); }
}, 15000);
