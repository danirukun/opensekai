import { z } from 'zod';
import { EasingSchema } from '../easing';
import { materialParameter, MaterialNameSchema, MaterialParameterSchema } from '../material-parameters';
import { defineNode, exit, finite, IdSchema, type DefaultRefs } from './define';

// Set and Reset Material Property (B38 R22–R23). A material transition is short, so its range is 0–3 s, and its easing
// default is OutCubic.
export const MAX_MATERIAL_TRANSITION_SECONDS = 3;
export const MATERIAL_EASING = 'OutCubic' as const;
const settings = z.strictObject({
 entityId: IdSchema,
 material: MaterialNameSchema,
 parameter: MaterialParameterSchema,
 transitionSeconds: finite.min(0).max(MAX_MATERIAL_TRANSITION_SECONDS).optional(),
 easing: EasingSchema.optional(),
});
type Settings = z.output<typeof settings>;
const transitionFields = [
 { key: 'transitionSeconds', label: 'Transition (s)', kind: 'number', min: 0, max: MAX_MATERIAL_TRANSITION_SECONDS },
 { key: 'easing', label: 'Easing', kind: 'easing', fallback: MATERIAL_EASING },
] as const;
const outputs = { ...exit, transitionEnd: 'flow' } as const;

// The two nodes of one target: `avatar` for a character, `prop` for a prop.
export const materialNodes = <const P extends string>(prefix: P, target: 'avatar' | 'prop', category: 'Character' | 'Scene', noun: 'Character' | 'Prop') => {
 const fields = [{ key: 'entityId', label: noun, kind: target }, { key: 'material', label: 'Material', kind: 'material' }, { key: 'parameter', label: 'Property', kind: 'materialParameter' }, ...transitionFields] as const;
 const keywords = ['material', 'color', 'colour', 'opacity', 'emission', 'glow', 'outline', 'rim', 'shade', 'tint', 'transition', 'fade'];
 const defaults = (refs: DefaultRefs): Settings | null => {
  const entityId = target === 'avatar' ? refs.avatarId : refs.propId, material = target === 'avatar' ? refs.material : refs.propMaterial;
  return entityId && material ? { entityId, material, parameter: 'baseColor', easing: MATERIAL_EASING } : null;
 };
 return [
  defineNode({ type: `${prefix}.setMaterialProperty`, label: `Set ${noun} Material Property`, category, keywords, settings, dynamicPorts: true, defaults, fields,
   ports: s => ({ inputs: { flow: 'flow', value: materialParameter(s.parameter).type }, outputs }),
   inputDefaultsFor: s => ({ value: materialParameter(s.parameter).defaultValue }) }),
  defineNode({ type: `${prefix}.resetMaterialProperty`, label: `Reset ${noun} Material Property`, category, keywords: [...keywords, 'reset', 'restore'], settings, defaults, fields,
   ports: () => ({ inputs: { flow: 'flow' }, outputs }) }),
 ] as const;
};

// Launch Prop (physics slice 4 R8, R9). The session throws the prop at the body of the bone.
export const LAUNCH_SPEED_MIN = 1, LAUNCH_SPEED_MAX = 30, LAUNCH_SPEED_DEFAULT = 8;
export const LAUNCH_BONES = ['head', 'chest', 'hips'] as const;
export type LaunchBone = (typeof LAUNCH_BONES)[number];
const launch = z.strictObject({ entityId: IdSchema, avatarId: IdSchema, bone: z.enum(LAUNCH_BONES), speed: finite.min(LAUNCH_SPEED_MIN).max(LAUNCH_SPEED_MAX) });
const launchNode = defineNode({ type: 'prop.launch', label: 'Launch Prop', category: 'Scene', keywords: ['launch', 'throw', 'ball', 'hit', 'physics', 'prop', 'character'], settings: launch,
 ports: () => ({ inputs: { flow: 'flow' }, outputs: { ...exit } }),
 defaults: refs => refs.dynamicPropId && refs.avatarId ? { entityId: refs.dynamicPropId, avatarId: refs.avatarId, bone: 'head' as const, speed: LAUNCH_SPEED_DEFAULT } : null,
 fields: [
  { key: 'entityId', label: 'Prop', kind: 'dynamicProp' }, { key: 'avatarId', label: 'Character', kind: 'avatar' },
  { key: 'bone', label: 'Bone', kind: 'choice', options: [{ value: 'head', label: 'Head' }, { value: 'chest', label: 'Chest' }, { value: 'hips', label: 'Hips' }] },
  { key: 'speed', label: 'Speed (m/s)', kind: 'number', min: LAUNCH_SPEED_MIN, max: LAUNCH_SPEED_MAX },
 ] });
export const PROP_NODES = [...materialNodes('prop', 'prop', 'Scene', 'Prop'), launchNode] as const;
