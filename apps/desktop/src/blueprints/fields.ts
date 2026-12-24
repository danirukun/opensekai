import { appliedParameters, DATA_TYPE_LABELS, type AssetRecord, type BlueprintField, type MaterialParameter, DATA_TYPES, defaultBlueprintValue, HUMANOID_BONES, isBlueprintValue, isListType, itemType, KEYSTROKE_CODES, MAX_BLUEPRINT_LIST_LENGTH, MAX_NODE_BONES, propertiesFor, type BlueprintValue, type BlueprintVariable, type DataType, type ListType, type PropertyKey, type ScalarType, type ScalarValue, type SceneView, type Vec3 } from '@opensekai/contracts';

export function parseCases(text: string): number[] | null {
 const parts = text.split(',').map(part => part.trim()).filter(part => part !== '');
 if (parts.length < 1 || parts.length > 8 || !parts.every(part => /^-?\d+$/.test(part))) return null;
 const cases = parts.map(Number);
 return new Set(cases).size === cases.length && cases.every(value => Math.abs(value) <= 1e6) ? cases : null;
}
export const formatCases = (cases: readonly number[]): string => cases.join(', ');
export const dataTypeOptions = (types: readonly DataType[] = DATA_TYPES) => types.map(type => ({ value: type, label: DATA_TYPE_LABELS[type] }));
export const asDataType = (text: string): DataType | null => (DATA_TYPES as readonly string[]).includes(text) ? text as DataType : null;
export function newVariable(existing: readonly BlueprintVariable[], type: DataType, id: string): BlueprintVariable {
 const label = DATA_TYPE_LABELS[type], names = new Set(existing.map(variable => variable.name));
 let n = 1;
 while (names.has(`${label} ${n}`)) n++;
 return { id, name: `${label} ${n}`, type, default: defaultBlueprintValue(type) } as BlueprintVariable;
}
// `#rgb` or `#rrggbb`, with an optional `#` and in any case, as the kit color picker reads it.
const hexColor = (text: string): string | null => {
 const digits = text.trim().replace(/^#/, '').toLowerCase();
 return /^[0-9a-f]{6}$/.test(digits) ? `#${digits}` : /^[0-9a-f]{3}$/.test(digits) ? `#${[...digits].map(digit => digit + digit).join('')}` : null;
};
// One scalar value from the text of an inline or default editor, or null when the text does not fit the type.
// A Vector3 is `x, y, z`. A color is hex text. Boolean editors are checkboxes and do not use text.
export function parseScalar(type: Exclude<ScalarType, 'boolean'>, text: string): ScalarValue | null {
 const number = (part: string) => part.trim() === '' ? Number.NaN : Number(part);
 const value: unknown = type === 'string' ? text
  : type === 'vector3' ? (parts => parts.length === 3 ? parts.map(number) : null)(text.split(','))
  : type === 'color' ? hexColor(text)
  : number(text);
 return value !== null && isBlueprintValue(type, value) ? value as ScalarValue : null;
}
// A string item is plain text when that is safe, else one JSON string, so an empty item, an item with a line break or edge
// spaces, and an item that starts with a quote keep their value. macOS smart quotes turn typed `"` into `“` or `”`.
const QUOTES = `"'\u201c\u201d\u2018\u2019`;
const plainSafe = (text: string) => text !== '' && !/[\r\n]/.test(text) && text.trim() === text && !QUOTES.includes(text[0]!);
export const formatStringItem = (text: string): string => plainSafe(text) ? text : JSON.stringify(text);
// A line wrapped in straight or curly quotes is a JSON string (the outer quotes become straight). Any other line, and a
// wrapped line that is not valid JSON, is literal text.
export function parseStringItem(line: string): string {
 if (line.length >= 2 && QUOTES.includes(line[0]!) && QUOTES.includes(line.at(-1)!)) {
  // A smart quote after a backslash was an escaped straight quote.
  const inner = line.slice(1, -1).replace(/\\[\u201c\u201d]/g, '\\"');
  try { const value: unknown = JSON.parse(`"${inner}"`); if (typeof value === 'string') return value; } catch { /* literal text */ }
 }
 return line;
}
const formatScalar = (value: ScalarValue): string => Array.isArray(value) ? value.join(', ') : typeof value === 'string' ? formatStringItem(value) : String(value);
// A list default as text: one item on each line. Blank lines are ignored.
export const formatList = (values: readonly ScalarValue[]): string => values.map(formatScalar).join('\n');
export function parseList(type: ListType, text: string): BlueprintValue | null {
 const item = itemType(type), lines = text.split('\n').map(line => line.trim()).filter(line => line !== '');
 if (lines.length > MAX_BLUEPRINT_LIST_LENGTH) return null;
 const items = lines.map(line => item === 'boolean' ? ({ true: true, false: false } as Record<string, boolean>)[line.toLowerCase()] ?? null
  : item === 'string' ? parseStringItem(line) : parseScalar(item, line));
 return items.every(value => value !== null) && isBlueprintValue(type, items) ? items as BlueprintValue : null;
}
export const vectorParts = (value: Vec3, index: number, text: string): Vec3 | null => {
 const part = parseScalar('number', text);
 return part === null ? null : value.map((item, i) => i === index ? part : item) as Vec3;
};
export function keyLabel(code: string): string {
 if (code.startsWith('Key')) return code.slice(3);
 if (code.startsWith('Digit')) return code.slice(5);
 if (code.startsWith('Numpad')) return `Numpad ${code.slice(6)}`;
 if (code.startsWith('Arrow')) return `${code.slice(5)} Arrow`;
 return code;
}
export const keyOptions = () => KEYSTROKE_CODES.map(code => ({ value: code, label: keyLabel(code) }));
export function propertyOptions(scene: SceneView | null, entityId: string): { value: PropertyKey; label: string }[] {
 const kind = scene?.entities.find(entity => entity.id === entityId)?.kind;
 return kind ? propertiesFor(kind).map(property => ({ value: property.key, label: property.label })) : [];
}
// An entity change can leave a property the new entity lacks; Position applies to every placed entity.
export function fitPropertySettings<S extends { entityId: string; property: PropertyKey }>(settings: S, scene: SceneView | null): S {
 const options = propertyOptions(scene, settings.entityId);
 return options.length === 0 || options.some(option => option.value === settings.property) ? settings : { ...settings, property: 'position' };
}
const words = (name: string) => name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, letter => letter.toUpperCase());
export const boneLabel = words;
export const boneOptions = () => HUMANOID_BONES.map(bone => ({ value: bone, label: words(bone) }));
// Each entry of a bones list offers the bones that no other entry uses.
export const boneEntryOptions = (bones: readonly string[], index: number) => boneOptions().filter(option => option.value === bones[index] || !bones.includes(option.value));
// Add and remove give the same list back at the limits (1 to 32 bones).
export const addBone = (bones: string[]): string[] => {
 const next = HUMANOID_BONES.find(bone => !bones.includes(bone));
 return bones.length < MAX_NODE_BONES && next !== undefined ? [...bones, next] : bones;
};
export const removeBone = (bones: string[], index: number): string[] => bones.length > 1 ? bones.filter((_, i) => i !== index) : bones;

type RowsField = Extract<BlueprintField, { kind: 'rows' }>;
type Settings = Record<string, unknown>;
type Row = Record<string, unknown>;
const rows = (settings: Settings, field: RowsField) => settings[field.key] as Row[];
// Add and remove give the same settings object back at the field limit.
export const addRow = (settings: Settings, field: RowsField): Settings =>
 rows(settings, field).length < field.max ? { ...settings, [field.key]: [...rows(settings, field), structuredClone(field.newRow)] } : settings;
export const removeRow = (settings: Settings, field: RowsField, index: number): Settings =>
 rows(settings, field).length > field.min ? { ...settings, [field.key]: rows(settings, field).filter((_, i) => i !== index) } : settings;
// A pendulum input that turns into a blend shape input needs a name.
const fitRow = (row: Row): Row => row.kind === 'blendShape' && row.blendShape === null ? { ...row, blendShape: 'jawOpen' } : row;
export const setRowCell = (settings: Settings, field: RowsField, index: number, key: string, value: unknown): Settings =>
 ({ ...settings, [field.key]: rows(settings, field).map((row, i) => i === index ? fitRow({ ...row, [key]: value }) : row) });
export const cellNumber = (text: string): number | null => { const value = parseScalar('number', text); return typeof value === 'number' ? value : null; };
export const rangePart = (range: readonly [number, number], index: 0 | 1, text: string): [number, number] | null => {
 const part = cellNumber(text);
 return part === null ? null : index === 0 ? [part, range[1]] : [range[0], part];
};

// B38 R23: the Material and Property choices of a Set or Reset Material Property node.
type Option<T extends string = string> = { value: T; label: string };
/** The model record of a character, or of a prop with an asset model. */
export function materialRecord(scene: SceneView | null, assets: readonly AssetRecord[], entityId: string): AssetRecord | undefined {
 const entity = scene?.entities.find(item => item.id === entityId);
 const assetId = entity?.kind === 'avatar' ? entity.assetId : entity?.kind === 'mesh' && entity.source.kind === 'asset' ? entity.source.assetId : null;
 return assetId === null || assetId === undefined ? undefined : assets.find(asset => asset.id === assetId);
}
/** The props with an asset model, which have materials. */
export const propOptions = (scene: SceneView | null): Option[] =>
 (scene?.entities ?? []).filter(entity => entity.kind === 'mesh' && entity.source.kind === 'asset').map(entity => ({ value: entity.id, label: entity.name }));
/** The props whose Body is Dynamic (physics slice 4 R9). The first one is the default prop of Launch Prop. */
export const dynamicPropOptions = (scene: SceneView | null): Option[] =>
 (scene?.entities ?? []).filter(entity => entity.kind === 'mesh' && entity.physics?.body === 'dynamic').map(entity => ({ value: entity.id, label: entity.name }));
/** The record materials of the entity, in file order. */
export const materialOptions = (scene: SceneView | null, assets: readonly AssetRecord[], entityId: string): Option[] =>
 (materialRecord(scene, assets, entityId)?.materials ?? []).map(material => ({ value: material.name, label: material.name }));
/** The parameters that apply to the material, in R14 order; none for a missing material. */
export function materialParameterOptions(scene: SceneView | null, assets: readonly AssetRecord[], entityId: string, name: string): Option<MaterialParameter>[] {
 const material = materialRecord(scene, assets, entityId)?.materials?.find(item => item.name === name);
 return material ? appliedParameters(material).map(spec => ({ value: spec.key, label: spec.label })) : [];
}
/** A material change keeps the parameter when it applies, else it takes the first parameter that applies. */
export function fitMaterialSettings<S extends { entityId: string; material: string; parameter: MaterialParameter }>(settings: S, scene: SceneView | null, assets: readonly AssetRecord[]): S {
 const options = materialParameterOptions(scene, assets, settings.entityId, settings.material);
 return options.length === 0 || options.some(option => option.value === settings.parameter) ? settings : { ...settings, parameter: options[0]!.value };
}
