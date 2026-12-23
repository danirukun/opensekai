import {TrackingConfigSchema,TrackingSmoothingSchema,TrackingProbeParamsSchema,TrackingProbeSchema,TrackingCalibrationSchema,TrackingMappingSchema,AvatarIdleSchema,AvatarTrackingSchema,AvatarPoseSchema,TrackingStatusSchema,TrackingUpdateSchema,FACE_ONLY_TRACKING_KINDS,HUMANOID_BONES} from './tracking';
import {AvatarAnimationSchema} from './avatar-animation';
import { BlueprintGraphSchema, BlueprintSetSchema } from './blueprint';
import { BlueprintBatchSchema } from './blueprint-ops';
import { ExpectationSchema, PROPOSAL_LIMITS } from './proposal';
import { BlueprintDebugParamsSchema, BlueprintDebugSchema } from './blueprint-debug';
import { KEYSTROKE_CODES } from './blueprint-nodes';
import { DeviceKindListSchema, DeviceUpdateSchema } from './devices';
import { IntegrationsSetParamsSchema, YouTubeInputSchema, YouTubeStatusSchema } from './youtube';
import { ScalarValueSchema } from './blueprint-values';
import { z } from "zod";
import { CameraGradingSchema } from './grading';
import { AvatarLightingSchema } from './avatar-lighting';
import { AvatarPhysicsSchema, MAX_PHYSICAL_PROPS, MeshPhysicsSchema, PhysicsProbeParamsSchema, PhysicsProbeSchema, physicalPropsError } from './physics';
import { CameraEffectsSchema } from './camera-effects';
import { CameraAntiAliasingSchema, QualityProfileIdSchema, OUTPUT_FRAME_LIMITS, OUTPUT_RENDER_SCALES, isOutputSize, isDefaultOutputFormat } from './quality';
import { AvatarRigSchema, VmcPosesEnvelopeSchema, VmcSenderSettingsSchema, VmcSenderStatusSchema } from './vmc-sender';
import { AssetExpressionsSchema, AvatarExpressionsSchema, ExpressionNameSchema, ExpressionSettingsSchema, ExpressionStateSchema, ARKIT_NAMES } from './expressions';
import { AssetMeshesSchema, HiddenMeshesSchema, MeshListSchema } from './meshes';
import { AssetMaterialsSchema, MaterialGroupSchema, MaterialListSchema } from './material-parameters';
import { isWebScreenUrl } from './web-url';
import { CAPTURE_STATES, CAPTURE_TEXT_LIMITS, captureTextLength, normalizeCaptureText } from './capture';
import { SENSOR_PRESETS, type SensorPresetId } from './lens-math';
import { normalizeLens, normalizeLensWrite } from './lens';
import type { AppApi, Capability, Reply, ValidatedCall } from "./types";
export const LIMITS = {
    jsonBytes: 262144,
    diagnosticsBytes: 2048,
    clockBytes: 2048,
    trackingClockBytes: 65536,
    captureEnvelopeBytes: 3145728,
    pngBytes: 2097152,
    pendingCalls: 32,
    queuedFrames: 2,
    rpcTimeoutMs: 2000,
    screenshotPngBytes: 8388608,
    screenshotEnvelopeBytes: 12582912,
    screenshotTimeoutMs: 5000,
    cameras: 8,
    lights: 32,
    litLights: 8,
    shadowLights: 2,
    hazes: 1,
    snows: 1,
    fpsCounters: 1,
    vmcSenders: 4,
    screens: 16,
    webScreens: 4,
    videoScreens: 4,
    captureScreens: 2,
    physicalProps: MAX_PHYSICAL_PROPS
} as const;
// B34b R3: the one place for each light budget message, in check order.
export const LIGHT_BUDGET_MESSAGES = {
    lights: `Scene has the maximum of ${LIMITS.lights} lights`,
    litLights: `Scene has the maximum of ${LIMITS.litLights} lit lights`,
    shadowLights: `Scene has the maximum of ${LIMITS.shadowLights} shadow lights`
} as const;
type LightFlags = { affectCharacters: boolean; affectProps: boolean; affectEnvironment: boolean };
export const isLitLight = (light: LightFlags): boolean => light.affectCharacters || light.affectProps || light.affectEnvironment;
export function lightBudgetError(entities: readonly { kind: string; light?: LightFlags & { shadow: { enabled: boolean } } }[]): string | null {
    const lights = entities.flatMap(e => e.kind === 'light' && e.light ? [e.light] : []);
    if (lights.length > LIMITS.lights) return LIGHT_BUDGET_MESSAGES.lights;
    if (lights.filter(isLitLight).length > LIMITS.litLights) return LIGHT_BUDGET_MESSAGES.litLights;
    if (lights.filter(l => l.shadow.enabled).length > LIMITS.shadowLights) return LIGHT_BUDGET_MESSAGES.shadowLights;
    return null;
}
export const isLightBudgetMessage = (text: string): boolean => (Object.values(LIGHT_BUDGET_MESSAGES) as string[]).includes(text);
export const lightBudgetIssue = (error: z.ZodError): string | null => error.issues.find(issue => isLightBudgetMessage(issue.message))?.message ?? null;
export const IdSchema = z.string().min(1).max(256);
const n = z.number().finite(), u = n.int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const Vec3Schema = z.tuple([
    n,
    n,
    n
]);
export const QuatSchema = z.tuple([
    n,
    n,
    n,
    n
]).refine(q => Math.abs(Math.hypot(...q) - 1) <= 0.001);
export const BackendSchema = z.enum([
    "webgpu",
    "webgl2"
]);
export const CapabilitySchema = z.enum([
    "read",
    "edit",
    "capture",
    "benchmark"
]);
export const CapabilitiesSchema = z.array(CapabilitySchema).refine(values => new Set(values).size === values.length, "Duplicate capabilities");
export const ErrorCodeSchema = z.enum([
    "INVALID_INPUT",
    "CONFLICT",
    "FORBIDDEN",
    "UNAVAILABLE",
    "NOT_FOUND",
    "UNSUPPORTED",
    "TIMEOUT",
    "RATE_LIMITED",
    "BUSY",
    "CANCELLED",
    "VERSION_MISMATCH",
    "STALE_FRAME"
]);
export const AppErrorSchema = z.strictObject({
    code: ErrorCodeSchema,
    message: z.string(),
    ids: z.array(IdSchema)
});
export const replySchema = <T extends z.ZodType>(data: T) => z.union([
    z.strictObject({
        ok: z.literal(true),
        data
    }),
    z.strictObject({
        ok: z.literal(false),
        error: AppErrorSchema
    })
]);
export const TransformSchema = z.strictObject({
    position: Vec3Schema,
    rotation: QuatSchema,
    scale: z.tuple([
        n.positive(),
        n.positive(),
        n.positive()
    ])
});
export const EntityBaseSchema = z.strictObject({
    id: IdSchema,
    name: z.string(),
    visible: z.boolean(),
    transform: TransformSchema
});
export const SensorPresetSchema = z.enum(Object.keys(SENSOR_PRESETS) as [SensorPresetId, ...SensorPresetId[]]);
// Accepts a legacy `{fovDegrees,near,far}` triple or a full physical lens; `normalizeLens` always migrates to the full shape (D12).
const LensFieldsSchema = z.strictObject({
    focalLengthMm: n.min(12).max(300),
    fStop: n.min(1).max(32),
    focusDistance: n.positive(),
    autofocus: z.boolean(),
    sensorPreset: SensorPresetSchema,
    fovDegrees: n.min(1).max(179),
    near: n.positive(),
    far: n.positive()
}).refine(l => l.far > l.near);
export const LensSchema = z.preprocess(v => normalizeLens(v) ?? v, LensFieldsSchema);
// `setCameraLens` keeps the written fovDegrees; the session resolves it against the current lens (`resolveLensWrite`).
export const LensWriteSchema = z.preprocess(v => normalizeLensWrite(v) ?? v, LensFieldsSchema);
// Warudo Control Mode. A missing field means `none`, so an old show does not change.
export const CameraNavigationSchema = z.discriminatedUnion("mode", [
    z.strictObject({ mode: z.literal("none") }),
    z.strictObject({ mode: z.literal("freeLook"), sensitivity: n.min(0.1).max(10) }),
    z.strictObject({
        mode: z.literal("orbitCharacter"),
        sensitivity: n.min(0.1).max(10),
        targetId: IdSchema.nullable(),
        pivotOffset: z.tuple([n.min(-1000).max(1000), n.min(-1000).max(1000), n.min(-1000).max(1000)])
    })
]);
export const HexColorSchema = z.string().regex(/^#[0-9a-f]{6}$/);
export const LightColorSchema = HexColorSchema;
export const CameraSkyKindSchema = z.enum(['none', 'color', 'image', 'hdr']);
export const CameraSkySchema = z.strictObject({
    kind: CameraSkyKindSchema,
    color: HexColorSchema.optional(),
    assetId: IdSchema.nullable().optional(),
    intensity: z.number().min(0).max(2).optional(),
    blurriness: z.number().min(0).max(1).optional(),
    ibl: z.boolean().optional()
}).refine(sky => sky.kind !== 'color' || sky.color !== undefined, 'A color sky needs a color')
  .refine(sky => (sky.kind !== 'image' && sky.kind !== 'hdr') || sky.assetId != null, 'An image or HDR sky needs an assetId');
export const LightShadowSchema = z.strictObject({
    enabled: z.boolean(),
    intensity: n.min(0).max(1),
    soft: z.boolean(),
    bias: n.min(-0.01).max(0.01),
    normalBias: n.min(0).max(1)
});
// The full cone angle in degrees, as Warudo and Unity show it (B13 R1).
export const LightConeSchema = z.strictObject({
    angleDegrees: n.min(1).max(170),
    penumbra: n.min(0).max(1)
});
export const LightBeamSchema = z.strictObject({
    enabled: z.boolean(),
    intensity: n.min(0).max(4),
    softness: n.min(0).max(1)
});
export const LightSettingsSchema = z.strictObject({
    type: z.enum(["directional", "point", "spot", "ambient"]),
    color: LightColorSchema,
    intensity: n.min(0).max(1000),
    range: n.min(0).max(1000),
    affectCharacters: z.boolean(),
    affectProps: z.boolean(),
    affectEnvironment: z.boolean(),
    shadow: LightShadowSchema,
    cone: LightConeSchema.optional(),
    volumetric: z.boolean().optional(),
    beam: LightBeamSchema.optional()
}).refine(l => l.type !== "spot" || l.cone !== undefined, "A spot light needs a cone")
    .refine(l => l.type !== "ambient" || !l.shadow.enabled, "An ambient light has no shadow")
    .refine(l => l.volumetric !== true || l.type === "point" || l.type === "spot", "Only point and spot lights scatter in haze")
    .refine(l => l.beam?.enabled !== true || l.type === "spot", "Only a spot light has a beam");
export const HazeSettingsSchema = z.strictObject({
    density: n.min(0).max(2),
    smoke: n.min(0).max(3),
    intensity: n.min(0).max(4),
    drift: n.min(0).max(2)
});
export const SnowSettingsSchema = z.strictObject({
    rate: n.min(0).max(1),
    fallSpeed: n.min(0.2).max(3),
    flakeSize: n.min(0.5).max(2),
    flutter: n.min(0).max(2),
    windDirection: n.min(0).max(360),
    windSpeed: n.min(0).max(5),
    buildUpSeconds: n.min(5).max(600),
    meltSeconds: n.min(5).max(600),
    thickness: n.min(0).max(0.05),
    settleOnCharacters: z.boolean(),
    settleOnProps: z.boolean(),
    settleOnEnvironment: z.boolean()
});
export const FpsCounterCornerSchema = z.enum(["topLeft", "topRight", "bottomLeft", "bottomRight"]);
// Size is in pixels of a 1080-pixel output (B19 R1).
export const FpsCounterSettingsSchema = z.strictObject({
    corner: FpsCounterCornerSchema,
    size: n.int().min(8).max(128),
    color: LightColorSchema
});
export const ReflectionsIntensitySchema = n.min(0).max(2);
// B30 R1: the page viewport in CSS pixels and the URL rule of R2. B31 adds capture members.
export const WebScreenSchema = z.strictObject({
    url: z.string().refine(isWebScreenUrl, 'Enter an https URL').nullable(),
    width: n.int().min(64).max(3840),
    height: n.int().min(64).max(2160),
    onTop: z.boolean()
});
export const ScreenVideoSchema = z.strictObject({ assetId: IdSchema.nullable(), autoPlay: z.boolean(), loop: z.boolean(), volume: n.min(0).max(1) });
// B31 R2: a capture source is a description that the host matches to a display or a window. Each string is normalized.
const captureText = (min: number, max: number) => z.string().refine(value => value === normalizeCaptureText(value, max) && captureTextLength(value) >= min && captureTextLength(value) <= max, 'Invalid capture text');
export const CaptureSourceSchema = z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("display"), name: captureText(1, CAPTURE_TEXT_LIMITS.name), ordinal: n.int().min(0).max(7) }),
    z.strictObject({ kind: z.literal("window"), app: captureText(1, CAPTURE_TEXT_LIMITS.app), title: captureText(0, CAPTURE_TEXT_LIMITS.title) })
]);
export const ScreenCaptureSchema = z.strictObject({ target: z.enum(["display", "window"]), source: CaptureSourceSchema.nullable(), cursor: z.boolean() })
    .refine(capture => capture.source === null || capture.source.kind === capture.target, 'The source kind must match the target');
export const ScreenContentSchema = z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("image"), assetId: IdSchema.nullable() }),
    WebScreenSchema.extend({ kind: z.literal("web") }),
    ScreenVideoSchema.extend({ kind: z.literal("video") }),
    z.strictObject({ kind: z.literal("capture"), target: z.enum(["display", "window"]), source: CaptureSourceSchema.nullable(), cursor: z.boolean() })
]);
export const isCaptureScreen = (entity: { kind: string; content?: { kind: string } }): boolean => entity.kind === 'screen' && entity.content?.kind === 'capture';
export const isVideoScreen = (entity: { kind: string; content?: { kind: string } }): boolean => entity.kind === 'screen' && entity.content?.kind === 'video';
export const SceneEntitySchema = z.discriminatedUnion("kind", [
    EntityBaseSchema.extend({
        kind: z.literal("mesh"),
        source: z.discriminatedUnion("kind", [
            z.strictObject({
                kind: z.literal("box")
            }),
            z.strictObject({
                kind: z.literal("asset"),
                assetId: IdSchema.nullable()
            })
        ]),
        materials: MaterialGroupSchema.optional(),
        physics: MeshPhysicsSchema.optional()
    }),
    EntityBaseSchema.extend({
        kind: z.literal("avatar"),
        assetId: IdSchema.nullable(),
        tracking: AvatarTrackingSchema.optional(),
        idleAnimation: AvatarIdleSchema.optional(),
        animation: AvatarAnimationSchema.optional(),
        expressions: AvatarExpressionsSchema.optional(),
        hiddenMeshes: HiddenMeshesSchema.optional(),
        lighting: AvatarLightingSchema.optional(),
        materials: MaterialGroupSchema.optional(),
        physics: AvatarPhysicsSchema.optional()
    }),
    EntityBaseSchema.extend({kind:z.literal('tracking'),config:TrackingConfigSchema,generation:u,smoothing:TrackingSmoothingSchema.optional(),calibration:TrackingCalibrationSchema.optional(),mapping:TrackingMappingSchema.optional()}),
    EntityBaseSchema.extend({
        kind: z.literal("environment"),
        assetId: IdSchema.nullable(),
        reflectionsIntensity: ReflectionsIntensitySchema.optional(),
        allowLightsToAffectCharacters: z.boolean().optional()
    }),
    EntityBaseSchema.extend({
        kind: z.literal("light"),
        light: LightSettingsSchema
    }),
    EntityBaseSchema.extend({
        kind: z.literal("haze"),
        haze: HazeSettingsSchema
    }),
    EntityBaseSchema.extend({
        kind: z.literal("snow"),
        snow: SnowSettingsSchema
    }),
    EntityBaseSchema.extend({
        kind: z.literal("fpsCounter"),
        fpsCounter: FpsCounterSettingsSchema
    }),
    EntityBaseSchema.extend({
        kind: z.literal("vmcSender"),
        vmcSender: VmcSenderSettingsSchema
    }),
    EntityBaseSchema.extend({
        kind: z.literal("screen"),
        content: ScreenContentSchema
    }),
    EntityBaseSchema.extend({
        kind: z.literal("camera"),
        lens: LensSchema,
        renderEnvironment: z.boolean().optional(),
        antiAliasing: CameraAntiAliasingSchema.optional(),
        grading: CameraGradingSchema.optional(),
        effects: CameraEffectsSchema.optional(),
        navigation: CameraNavigationSchema.optional(),
        sky: CameraSkySchema.optional()
    })
]);
export const OutputSpecSchema = z.strictObject({
    id: IdSchema,
    cameraId: IdSchema,
    width: u.positive(),
    height: u.positive(),
    fps: z.union(OUTPUT_FRAME_LIMITS.map(fps => z.literal(fps))),
    renderScale: z.union(OUTPUT_RENDER_SCALES.map(scale => z.literal(scale))).optional()
}).refine(isOutputSize, 'Invalid output size');
// The scene shape and reference checks without the light budget; SceneViewSchema adds the budget.
const SceneViewShapeSchema = z.strictObject({
    schemaVersion: z.literal(1),
    sceneId: IdSchema,
    revision: u,
    entities: z.array(SceneEntitySchema).max(64),
    outputs: z.array(OutputSpecSchema).max(64)
}).refine(s => {
 const sources=s.entities.filter(e=>e.kind==='tracking');
 if(s.entities.filter(e=>e.kind==='environment').length>1)return false;
 if(sources.length>4||s.entities.filter(e=>e.kind==='avatar').length>2||s.entities.filter(e=>e.kind==='camera').length>LIMITS.cameras)return false;
 if(s.entities.filter(e=>e.kind==='haze').length>LIMITS.hazes)return false;
 if(s.entities.filter(e=>e.kind==='snow').length>LIMITS.snows)return false;
 if(s.entities.filter(e=>e.kind==='fpsCounter').length>LIMITS.fpsCounters)return false;
 if(physicalPropsError(s.entities))return false;
 if(s.entities.filter(e=>e.kind==='screen').length>LIMITS.screens||s.entities.filter(isVideoScreen).length>LIMITS.videoScreens)return false;
 if(s.entities.filter(e=>e.kind==='screen'&&e.content.kind==='web').length>LIMITS.webScreens)return false;
 if(s.entities.filter(isCaptureScreen).length>LIMITS.captureScreens||!s.entities.every(e=>e.kind!=='screen'||e.content.kind!=='capture'||e.content.source===null||e.content.source.kind===e.content.target))return false;
 const senders=s.entities.filter(e=>e.kind==='vmcSender');
 if(senders.length>LIMITS.vmcSenders||!senders.every(e=>e.vmcSender.avatarId===null||s.entities.some(a=>a.id===e.vmcSender.avatarId&&a.kind==='avatar')))return false;
 if(!s.entities.every(e=>{if(e.kind!=='camera'||e.navigation?.mode!=='orbitCharacter')return true;const target=e.navigation.targetId;return target===null||s.entities.some(a=>a.id===target&&a.kind==='avatar');}))return false;
 if(!s.outputs.every(o=>o.id!=='preview_main'||isDefaultOutputFormat(o)))return false;
 if(new Set(s.entities.map(e=>e.id)).size!==s.entities.length||new Set(s.outputs.map(o=>o.id)).size!==s.outputs.length||!s.outputs.every(o=>s.entities.some(e=>e.id===o.cameraId&&e.kind==='camera')))return false;
 // Only the face slot (index 1) accepts an iFacialMocap source.
 return s.entities.every(e=>e.kind!=='avatar'||!e.tracking||[e.tracking.bodySourceId,e.tracking.faceSourceId,e.tracking.fingersSourceId??null].every((id,index)=>id===null||sources.some(source=>source.id===id&&(index===1||!FACE_ONLY_TRACKING_KINDS.includes(source.config.kind)))));
}, 'Duplicate ID, budget or invalid reference');
export const SceneViewSchema = SceneViewShapeSchema.superRefine((s, ctx) => {
    const message = lightBudgetError(s.entities);
    if (message) ctx.addIssue({ code: 'custom', message, path: ['entities'] });
});
const hasShowOutputs = (scene: { outputs: { id: string }[] }) => ['output_main', 'preview_main'].every(id => scene.outputs.some(output => output.id === id));
export const ShowSceneSchema = SceneViewSchema.refine(hasShowOutputs, 'Show requires main and preview outputs');
export const ShowDocumentSchema = z.strictObject({
    schemaVersion: z.literal(1),
    name: z.string().trim().min(1).max(128),
    scene: ShowSceneSchema,
    blueprints: BlueprintSetSchema
});
export const EntityNameSchema = z.string().trim().min(1).refine(name=>name.length<=128, 'Name is too long');
export const FitNeutralSchema=z.partialRecord(z.enum(ARKIT_NAMES),z.number().min(0).max(1));
export const PatchOpSchema = z.discriminatedUnion("kind", [
    z.strictObject({kind:z.literal('renameEntity'),entityId:IdSchema,name:EntityNameSchema}),
    z.strictObject({kind:z.literal('removeEntity'),entityId:IdSchema}),
    z.strictObject({kind:z.literal('setTrackingSmoothing'),entityId:IdSchema,smoothing:TrackingSmoothingSchema}),
    z.strictObject({kind:z.literal('createEntity'),entity:SceneEntitySchema}),
    z.strictObject({kind:z.literal('setCameraLens'),entityId:IdSchema,lens:LensWriteSchema}),
    z.strictObject({kind:z.literal('setAvatarIdle'),entityId:IdSchema,idleAnimation:AvatarIdleSchema}),
    z.strictObject({kind:z.literal('setAvatarAnimation'),entityId:IdSchema,animation:AvatarAnimationSchema}),
    z.strictObject({kind:z.literal('setAvatarTracking'),entityId:IdSchema,tracking:AvatarTrackingSchema}),
    z.strictObject({kind:z.literal('setAvatarModel'),entityId:IdSchema,assetId:IdSchema.nullable()}),
    z.strictObject({kind:z.literal('setEnvironmentModel'),entityId:IdSchema,assetId:IdSchema.nullable()}),
    z.strictObject({kind:z.literal('setMeshModel'),entityId:IdSchema,assetId:IdSchema.nullable()}),
    z.strictObject({kind:z.literal('setScreenImage'),entityId:IdSchema,assetId:IdSchema.nullable()}),
    z.strictObject({kind:z.literal('setScreenWeb'),entityId:IdSchema,web:WebScreenSchema}),
    z.strictObject({kind:z.literal('setScreenVideo'),entityId:IdSchema,video:ScreenVideoSchema}),
    z.strictObject({kind:z.literal('setScreenCapture'),entityId:IdSchema,capture:ScreenCaptureSchema}),
    // Runtime only (B29 R10): the session applies it after the commit and never saves it.
    z.strictObject({kind:z.literal('controlScreenVideo'),entityId:IdSchema,action:z.enum(['play','pause','restart'])}),
    z.strictObject({kind:z.literal('setEnvironmentReflections'),entityId:IdSchema,reflectionsIntensity:ReflectionsIntensitySchema}),
    z.strictObject({kind:z.literal('setEnvironmentLighting'),entityId:IdSchema,allowLightsToAffectCharacters:z.boolean()}),
    z.strictObject({kind:z.literal('setLight'),entityId:IdSchema,light:LightSettingsSchema}),
    z.strictObject({kind:z.literal('setHaze'),entityId:IdSchema,haze:HazeSettingsSchema}),
    z.strictObject({kind:z.literal('setSnow'),entityId:IdSchema,snow:SnowSettingsSchema}),
    z.strictObject({kind:z.literal('setFpsCounter'),entityId:IdSchema,fpsCounter:FpsCounterSettingsSchema}),
    z.strictObject({kind:z.literal('setOutputFormat'),outputId:IdSchema,width:u.positive(),height:u.positive(),fps:OutputSpecSchema.shape.fps,renderScale:z.union(OUTPUT_RENDER_SCALES.map(scale => z.literal(scale)))}).refine(isOutputSize, 'Invalid output size'),
    z.strictObject({kind:z.literal('setVmcSender'),entityId:IdSchema,vmcSender:VmcSenderSettingsSchema}),
    z.strictObject({kind:z.literal('setHiddenMeshes'),entityId:IdSchema,hiddenMeshes:HiddenMeshesSchema}),
    z.strictObject({kind:z.literal('setMaterialValues'),entityId:IdSchema,materials:MaterialGroupSchema}),
    z.strictObject({kind:z.literal('setAvatarLighting'),entityId:IdSchema,lighting:AvatarLightingSchema.nullable()}),
    // Physics slice 2 R1 and R2: `null` removes the group.
    z.strictObject({kind:z.literal('setMeshPhysics'),entityId:IdSchema,physics:MeshPhysicsSchema.nullable()}),
    z.strictObject({kind:z.literal('setAvatarPhysics'),entityId:IdSchema,physics:AvatarPhysicsSchema.nullable()}),
    z.strictObject({kind:z.literal('setAvatarExpression'),entityId:IdSchema,name:ExpressionNameSchema,settings:ExpressionSettingsSchema.nullable()}),
    z.strictObject({kind:z.literal('setCameraRenderEnvironment'),entityId:IdSchema,renderEnvironment:z.boolean()}),
    z.strictObject({kind:z.literal('setCameraAntiAliasing'),entityId:IdSchema,antiAliasing:CameraAntiAliasingSchema}),
    z.strictObject({kind:z.literal('setCameraGrading'),entityId:IdSchema,grading:CameraGradingSchema.nullable()}),
    z.strictObject({kind:z.literal('setCameraEffects'),entityId:IdSchema,effects:CameraEffectsSchema.nullable()}),
    z.strictObject({kind:z.literal('setCameraNavigation'),entityId:IdSchema,navigation:CameraNavigationSchema}),
    z.strictObject({kind:z.literal('setCameraSky'),entityId:IdSchema,sky:CameraSkySchema.nullable()}),
    z.strictObject({kind:z.literal('setTrackingConfig'),entityId:IdSchema,config:TrackingConfigSchema}),
    z.strictObject({kind:z.literal('calibrateTracking'),entityId:IdSchema}),
    z.strictObject({kind:z.literal('fitBlendShapeRanges'),entityId:IdSchema,neutral:FitNeutralSchema}),
    z.strictObject({kind:z.literal('setTrackingCalibration'),entityId:IdSchema,calibration:TrackingCalibrationSchema.nullable()}),
    z.strictObject({kind:z.literal('setTrackingMapping'),entityId:IdSchema,mapping:TrackingMappingSchema}),
    z.strictObject({
        kind: z.literal("setTransform"),
        entityId: IdSchema,
        transform: TransformSchema
    }),
    z.strictObject({
        kind: z.literal("setVisibility"),
        entityId: IdSchema,
        visible: z.boolean()
    })
]);
export const ScenePatchSchema = z.strictObject({
    sceneId: IdSchema,
    expectedRevision: u,
    operations: z.array(PatchOpSchema).min(1).max(32)
});
export const ProposalApplyParamsSchema = z.strictObject({
    sceneId: IdSchema,
    expect: z.strictObject({ entities: z.array(ExpectationSchema).max(PROPOSAL_LIMITS.entities), blueprints: z.array(ExpectationSchema).max(PROPOSAL_LIMITS.blueprints) }),
    sceneOps: z.array(PatchOpSchema).max(PROPOSAL_LIMITS.sceneOps),
    blueprint: BlueprintBatchSchema.nullable(),
    output: z.strictObject({ outputId: IdSchema, cameraId: IdSchema }).nullable()
}).refine(p => p.sceneOps.length > 0 || p.blueprint !== null || p.output !== null, 'A proposal must change something');
export type ProposalApplyParams = z.infer<typeof ProposalApplyParamsSchema>;
const sha = z.string().regex(/^[a-f0-9]{64}$/);
const creditText = z.string().nullable();
export const AssetCreditsSchema = z.strictObject({
    title: creditText,
    author: creditText,
    license: creditText,
    sourceUrl: z.url().refine(value => /^https?:\/\//.test(value), 'Invalid source URL').nullable()
});
export const AssetCatalogSchema = z.strictObject({
    description: z.string().refine(d => d.length >= 1 && d.length <= 280, 'Invalid catalog description').nullable(),
    tags: z.array(z.string().refine(t => t.length >= 1 && t.length <= 32 && t === t.toLowerCase(), 'Invalid catalog tag')).max(8)
});
export const HDR_FORMATS = ['hdr'] as const;
export const HDR_LIMITS = { side: 8192, area: 33554432, bytes: 128 * 1024 * 1024 } as const;
export const IMAGE_FORMATS = ['png', 'jpeg', 'webp', 'gif'] as const;
export const IMAGE_LIMITS = { side: 8192, area: 33554432, frames: 4096, bytes: 64 * 1024 * 1024 } as const;
const isImageFormat = (format: string): boolean => (IMAGE_FORMATS as readonly string[]).includes(format);
const isHdrFormat = (format: string): boolean => (HDR_FORMATS as readonly string[]).includes(format);
export const VIDEO_FORMATS = ['mp4', 'webm'] as const;
export const VIDEO_CODECS = ['h264', 'hevc', 'vp8', 'vp9', 'av1'] as const;
export const VIDEO_AUDIO_CODECS = ['aac', 'mp3', 'opus', 'vorbis'] as const;
export const VIDEO_LIMITS = { side: 4096, durationMs: 14_400_000, bytes: 256 * 1024 * 1024 } as const;
const isVideoFormat = (format: string): boolean => (VIDEO_FORMATS as readonly string[]).includes(format);
export const ANIMATION_FORMATS = ['vrma', 'fbx'] as const;
export const ANIMATION_LIMITS = { durationMs: 600_000, bones: 64, keys: 4096 } as const;
const isAnimationFormat = (format: string): boolean => (ANIMATION_FORMATS as readonly string[]).includes(format);
const unitQuat = (x: number, y: number, z: number, w: number): boolean => Math.abs(Math.hypot(x, y, z, w) - 1) <= 0.001;
export const AssetAnimationTrackSchema = z.strictObject({
    times: z.array(n.nonnegative()).min(1).max(ANIMATION_LIMITS.keys),
    rotations: z.array(n),
}).refine(track => {
    if (track.rotations.length !== track.times.length * 4) return false;
    for (let i = 1; i < track.times.length; i++) if (!(track.times[i]! >= track.times[i - 1]!)) return false;
    for (let i = 0; i < track.times.length; i++) {
        const o = i * 4;
        if (!unitQuat(track.rotations[o]!, track.rotations[o + 1]!, track.rotations[o + 2]!, track.rotations[o + 3]!)) return false;
    }
    return true;
}, 'Invalid animation track');
export const AssetAnimationSchema = z.strictObject({
    durationMs: n.int().min(1).max(ANIMATION_LIMITS.durationMs),
    bones: z.record(z.string().refine(name => (HUMANOID_BONES as readonly string[]).includes(name)), AssetAnimationTrackSchema)
        .refine(bones => { const n = Object.keys(bones).length; return n >= 1 && n <= ANIMATION_LIMITS.bones; }, 'Invalid animation bone count'),
});
export const AssetVideoSchema = z.strictObject({
    width: n.int().min(1).max(VIDEO_LIMITS.side),
    height: n.int().min(1).max(VIDEO_LIMITS.side),
    durationMs: n.int().min(1).max(VIDEO_LIMITS.durationMs),
    videoCodec: z.enum(VIDEO_CODECS),
    audioCodec: z.enum(VIDEO_AUDIO_CODECS).nullable(),
    alpha: z.boolean()
});
// B29 R1: the codecs that each container allows, and alpha only for WebM VP8 or VP9.
const videoCodecsOk = (format: string, video: z.infer<typeof AssetVideoSchema>): boolean => format === 'mp4'
    ? ['h264', 'hevc', 'av1'].includes(video.videoCodec) && video.audioCodec !== 'vorbis' && !video.alpha
    : ['vp8', 'vp9', 'av1'].includes(video.videoCodec) && (video.audioCodec === null || video.audioCodec === 'opus' || video.audioCodec === 'vorbis') && (!video.alpha || video.videoCodec !== 'av1');
export const AssetImageSchema = z.strictObject({
    width: n.int().min(1).max(IMAGE_LIMITS.side),
    height: n.int().min(1).max(IMAGE_LIMITS.side),
    frames: n.int().min(1).max(IMAGE_LIMITS.frames)
}).refine(image => image.width * image.height <= IMAGE_LIMITS.area, 'Image area is too large');
// Physics slice 1 R1: the box around a model at rest, in the frame of the file, in metres.
export const BOUNDS_LIMIT = 10000;
const boundsValue = n.min(-BOUNDS_LIMIT).max(BOUNDS_LIMIT);
const boundsPoint = z.tuple([boundsValue, boundsValue, boundsValue]);
export const AssetBoundsSchema = z.strictObject({ min: boundsPoint, max: boundsPoint })
    .refine(bounds => bounds.min.every((value, axis) => value <= bounds.max[axis]!), 'Bounds min is above max');
export const AssetRecordSchema = z.strictObject({
    id: IdSchema,
    format: z.enum([
        "glb",
        "vrm",
        "vrma",
        "fbx",
        ...IMAGE_FORMATS,
        ...VIDEO_FORMATS,
        ...HDR_FORMATS
    ]),
    sha256: sha,
    bytes: u,
    sourceUrl: z.url().nullable(),
    licenseLabel: z.string(),
    importerVersion: z.literal(1),
    name: z.string().refine(name => name.trim().length > 0 && name.length <= 128, 'Invalid asset name'),
    credits: AssetCreditsSchema.optional(),
    catalog: AssetCatalogSchema.optional(),
    expressions: AssetExpressionsSchema,
    eyeBones: z.boolean().optional(),
    rig: AvatarRigSchema.optional(),
    meshes: AssetMeshesSchema.optional(),
    materials: AssetMaterialsSchema.optional(),
    bounds: AssetBoundsSchema.optional(),
    image: AssetImageSchema.optional(),
    video: AssetVideoSchema.optional(),
    animation: AssetAnimationSchema.optional()
}).refine(record => isImageFormat(record.format)
    ? record.image !== undefined && record.id.startsWith('image_') && record.expressions.length === 0 && record.rig === undefined && record.eyeBones === undefined && record.meshes === undefined && record.materials === undefined && record.animation === undefined
    : record.image === undefined && !record.id.startsWith('image_'), 'Image fields do not match the format')
  .refine(record => isVideoFormat(record.format)
    ? record.video !== undefined && record.id.startsWith('video_') && record.bytes <= VIDEO_LIMITS.bytes && videoCodecsOk(record.format, record.video) && record.expressions.length === 0 && record.rig === undefined && record.eyeBones === undefined && record.meshes === undefined && record.materials === undefined && record.animation === undefined
    : record.video === undefined && !record.id.startsWith('video_'), 'Video fields do not match the format')
  .refine(record => isHdrFormat(record.format)
    ? record.image !== undefined && record.id.startsWith('hdr_') && record.expressions.length === 0 && record.rig === undefined && record.eyeBones === undefined && record.meshes === undefined && record.materials === undefined && record.animation === undefined
    : !record.id.startsWith('hdr_'), 'HDR fields do not match the format')
  .refine(record => isAnimationFormat(record.format)
    ? record.animation !== undefined && record.id.startsWith('animation_') && record.expressions.length === 0 && record.rig === undefined && record.eyeBones === undefined && record.meshes === undefined && record.materials === undefined && record.image === undefined && record.video === undefined
    : record.animation === undefined && !record.id.startsWith('animation_'), 'Animation fields do not match the format')
  .refine(record => record.bounds === undefined || record.format === 'glb' || record.format === 'vrm', 'Only a model record has bounds');
export const isImageRecord = (record: { format: string }): boolean => isImageFormat(record.format);
export const isVideoRecord = (record: { format: string }): boolean => isVideoFormat(record.format);
export const isHdrRecord = (record: { format: string }): boolean => isHdrFormat(record.format);
export const isAnimationRecord = (record: { format: string }): boolean => isAnimationFormat(record.format);
// One page of `assetList`: the host answers it from the asset library, in ascending ID order.
export const AssetSummarySchema = z.strictObject({
    id: IdSchema,
    kind: z.enum(['avatar', 'scene', 'image', 'video', 'hdr', 'animation', 'fixture']),
    name: z.string().refine(name => name.trim().length > 0 && name.length <= 128, 'Invalid asset name'),
    credits: AssetCreditsSchema.optional(),
    catalog: AssetCatalogSchema.optional()
});
export const AssetListSchema = z.strictObject({
    assets: z.array(AssetSummarySchema).max(64),
    next: IdSchema.nullable()
});
export const ConnectionDescriptorSchema = z.strictObject({
    schemaVersion: z.literal(1),
    sessionId: IdSchema,
    httpOrigin: z.url().refine(v => {
        const x = new URL(v);
        return x.protocol === "http:" && x.hostname === "127.0.0.1" && x.pathname === "/" && !x.search && !x.hash && !x.username && !x.password;
    }),
    wsUrl: z.url().refine(v => {
        const x = new URL(v);
        return x.protocol === "ws:" && x.pathname === "/ws" && x.hostname === "127.0.0.1" && !x.search && !x.hash && !x.username && !x.password;
    }),
    role: z.enum([
        "publisher",
        "operator",
        "renderer"
    ]),
    token: z.string().min(1),
    capabilities: CapabilitiesSchema,
    outputId: IdSchema.nullable()
}).refine(d => new URL(d.wsUrl).host === new URL(d.httpOrigin).host).refine(d => d.role !== "renderer" || (d.outputId !== null && d.capabilities.every(c => c === "read")));
// B29 R11: the session-owned position of each video screen. It is not wrapped by the duration.
export const ScreenPlaybackSchema = z.strictObject({ entityId: IdSchema, playing: z.boolean(), positionMs: u });
// B43 R1: the session-owned spring reset count of each avatar that had a teleport.
export const SpringResetSchema = z.strictObject({ avatarId: IdSchema, count: u.min(1) });
// Snow cover R5: the session-owned cover of the snow entity.
export const SnowCoverSchema = z.strictObject({ entityId: IdSchema, cover: n.min(0).max(1) });
export const RuntimeFrameSchema = z.strictObject({
    schemaVersion: z.literal(1),
    sessionId: IdSchema,
    sequence: u,
    tick: u,
    elapsedMs: n.nonnegative(),
    scene: SceneViewSchema,
    blueprintRevision: u.optional(),
    avatarPoses:z.array(AvatarPoseSchema).max(2).optional(),
    trackingStatus:z.array(TrackingStatusSchema).max(4).refine(values=>new Set(values.map(value=>value.sourceId)).size===values.length).optional(),
    screenPlayback:z.array(ScreenPlaybackSchema).max(LIMITS.videoScreens).refine(values=>new Set(values.map(value=>value.entityId)).size===values.length).optional(),
    springResets:z.array(SpringResetSchema).max(2).refine(values=>new Set(values.map(value=>value.avatarId)).size===values.length).optional(),
    snow:SnowCoverSchema.optional()
});
export const FrameAppliedSchema = z.strictObject({
    outputId: IdSchema,
    sessionId: IdSchema,
    sequence: u,
    tick: u,
    revision: u,
    cameraId: IdSchema,
    backend: BackendSchema,
    cpuMs: n.nonnegative(),
    gpuMs: n.nonnegative().nullable(),
    warnings: z.array(AppErrorSchema),
    qualityProfile: QualityProfileIdSchema.optional()
});
const diagnosticCount = u.max(1_000_000);
export const VideoDecoderSupportSchema = z.enum(['supported', 'unsupported', 'missing']);
export const GpuTimerSupportSchema = z.enum(['supported', 'unsupported']);
export const CaptureStateSchema = z.enum(CAPTURE_STATES);
const uniqueEntities = (values: { entityId: string }[]) => new Set(values.map(value => value.entityId)).size === values.length;
// B31 R9: host state of each capture screen, sent to renderers in its own wire message. Frame does not change.
export const CaptureStreamIdSchema = z.string().regex(/^[0-9a-f]{32}$/);
export const CaptureScreenStatusSchema = z.strictObject({ entityId: IdSchema, streamId: CaptureStreamIdSchema.nullable(), state: CaptureStateSchema, width: u.max(1920), height: u.max(1920) });
export const CaptureStatusSchema = z.strictObject({
    kind: z.literal('captureStatus'),
    revision: u,
    screens: z.array(CaptureScreenStatusSchema).max(LIMITS.screens).refine(uniqueEntities).refine(values => values.filter(value => value.streamId !== null).length <= LIMITS.captureScreens)
});
export const RendererDiagnosticsSchema = z.strictObject({
 sessionId: IdSchema, outputId: IdSchema, rendererEpoch: IdSchema,
 sequence: u, revision: u, backend: BackendSchema,
 geometries: diagnosticCount, textures: diagnosticCount, liveMaterials: diagnosticCount,
 assetCacheEntries: diagnosticCount, activeRenderJob: z.boolean(), queuedFrames: diagnosticCount, queuedCaptures: diagnosticCount,
 // B31 R14: whether this renderer has VideoDecoder and decodes avc1.4d0029 at 1920 x 1080.
 videoDecoder: VideoDecoderSupportSchema.optional(),
 // Light scale R2: WebGPU timestamps on, or the WebGL 2 timer query extension.
 gpuTimer: GpuTimerSupportSchema.optional(),
});
export const DiagnosticsEnvelopeSchema = z.strictObject({ kind: z.literal("diagnostics"), diagnostics: RendererDiagnosticsSchema });
export const AppStatusSchema = z.strictObject({
    blueprintRevision: u.optional(),
    localAddresses: z.array(z.ipv4()).max(8).optional(),
    trackingStatus:z.array(TrackingStatusSchema).max(4).refine(values=>new Set(values.map(value=>value.sourceId)).size===values.length).optional(),
    vmcSenders: z.array(VmcSenderStatusSchema).max(LIMITS.vmcSenders).refine(values=>new Set(values.map(value=>value.entityId)).size===values.length).optional(),
    youtube: YouTubeStatusSchema.optional(),
    relayUrl: z.string().max(2048).startsWith('https://').optional(),
    captures: z.array(z.strictObject({ entityId: IdSchema, state: CaptureStateSchema })).max(LIMITS.screens).refine(uniqueEntities).optional(),
    schemaVersion: z.literal(1),
    sessionId: IdSchema,
    ready: z.boolean(),
    revision: u.nullable(),
    sceneId: IdSchema.optional(),
    capabilities: CapabilitiesSchema,
    warnings: z.array(AppErrorSchema),
    outputs: z.array(z.strictObject({
        outputId: IdSchema,
        connected: z.boolean(),
        lastFrame: FrameAppliedSchema.nullable(),
        videoDecoder: VideoDecoderSupportSchema.optional(),
        gpuTimer: GpuTimerSupportSchema.optional()
    }))
});
export const CaptureParamsSchema = z.strictObject({
    outputId: IdSchema,
    expectedRevision: u,
    preset: z.literal("diagnostic_v1"),
    maxAgeMs: z.literal(500)
});
export const CaptureRecordSchema = z.strictObject({
    id: IdSchema,
    outputId: IdSchema,
    revision: u,
    tick: u,
    sequence: u,
    backend: BackendSchema,
    cameraId: IdSchema,
    width: u.positive().max(1920),
    height: u.positive().max(1080),
    mimeType: z.literal("image/png"),
    bytes: u.max(LIMITS.pngBytes),
    sha256: sha,
    resourceUri: z.string().min(1),
    createdAtUtc: z.iso.datetime()
});
export const CameraScreenshotParamsSchema = z.strictObject({
    cameraId: IdSchema,
    expectedRevision: u
});
// `<UTC yyyyMMdd-HHmmss-SSS>-<camera part>[-1..-9].png`. The host makes the name; no client sends a path.
export const ScreenshotFileNameSchema = z.string().regex(/^\d{8}-\d{6}-\d{3}-[A-Za-z0-9_-]{1,64}(?:-[1-9])?\.png$/);
export const CameraScreenshotResultSchema = z.strictObject({
    fileName: ScreenshotFileNameSchema,
    width: z.literal(1920),
    height: z.literal(1080),
    bytes: u.positive().max(LIMITS.screenshotPngBytes),
    sha256: sha,
    cameraId: IdSchema,
    revision: u
});
export const BenchmarkParamsSchema = z.strictObject({
    requestId: IdSchema,
    fixtureId: z.literal("smoke_v1"),
    profileId: z.enum([
        "webgpu_smoke_v1",
        "webgl2_smoke_v1"
    ])
});
export const BenchmarkRunSchema = z.strictObject({
    id: IdSchema,
    state: z.enum([
        "warming",
        "measuring",
        "complete",
        "cancelled",
        "failed"
    ]),
    progress: n.min(0).max(1),
    summaryResourceUri: z.string().nullable(),
    error: ErrorCodeSchema.nullable()
});
export const EvidenceManifestSchema = z.strictObject({
    id: IdSchema,
    kind: z.enum([
        "capture",
        "benchmark"
    ]),
    sessionId: IdSchema,
    fixtureId: z.literal("smoke_v1"),
    appCommit: z.string(),
    resources: z.array(z.strictObject({
        uri: z.string(),
        mimeType: z.string(),
        sha256: sha,
        bytes: u
    }))
});
export const DiagnosticMarkerSchema = z.strictObject({
    sessionTag: u.max(4294967295),
    sequence: u.max(4294967295),
    tick: u.max(4294967295),
    revision: u.max(4294967295),
    cameraTag: u.max(4294967295)
});
export const CaptureBytesSchema = z.strictObject({
    frame: FrameAppliedSchema,
    png: z.instanceof(Uint8Array).refine(p => p.byteLength <= LIMITS.pngBytes),
    width: u.positive().max(1920),
    height: u.positive().max(1080)
});
export const HeldCodeListSchema = z.array(z.enum(KEYSTROKE_CODES as [string, ...string[]])).min(1).max(16);
export const InputUpdateSchema = z.strictObject({
    events: z.array(z.strictObject({ kind: z.literal('keystroke'), accelerator: z.string().min(1).max(64) })).min(1).max(16).optional(),
    held: HeldCodeListSchema.optional(),
    devices: DeviceUpdateSchema.optional(),
    youtube: YouTubeInputSchema.optional(),
}).refine(update => update.events !== undefined || update.held !== undefined || update.devices !== undefined || update.youtube !== undefined, 'Input update is empty');
export const BlueprintStatusSchema = z.strictObject({ graphId: IdSchema, kind: z.enum(['compile', 'runtime']), error: AppErrorSchema });
const KeystrokeListSchema = z.array(z.string().min(1).max(64)).max(64);
export const BlueprintInspectSchema = z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('snapshot'), revision: u, blueprints: BlueprintSetSchema, errors: z.array(BlueprintStatusSchema).max(16), keystrokes: KeystrokeListSchema.optional(), heldKeys: HeldCodeListSchema.optional(), devices: DeviceKindListSchema.optional(), youtube: z.literal(true).optional() }),
    z.strictObject({ kind: z.literal('delta'), revision: u, batches: z.array(BlueprintBatchSchema.extend({ revision: u })).max(32).refine(batches => batches.every(b => b.ops.every(op => op.kind !== 'replaceAll' && op.kind !== 'createGraph')), 'A delta cannot carry replaceAll or createGraph'), errors: z.array(BlueprintStatusSchema).max(16), keystrokes: KeystrokeListSchema.optional(), heldKeys: HeldCodeListSchema.optional(), devices: DeviceKindListSchema.optional(), youtube: z.literal(true).optional() }),
]);
export type InputUpdate = z.infer<typeof InputUpdateSchema>;
export type BlueprintStatus = z.infer<typeof BlueprintStatusSchema>;
export type BlueprintInspect = z.infer<typeof BlueprintInspectSchema>;
export const ParamSchemas = {
    appStatus: z.strictObject({}),
    sceneInspect: z.strictObject({
        sceneId: IdSchema
    }),
    scenePatch: ScenePatchSchema,
    sceneReplace: z.strictObject({ scene: ShowSceneSchema, expectedRevision: u }),
    cameraSelect: z.strictObject({
        outputId: IdSchema,
        cameraId: IdSchema,
        expectedRevision: u
    }),
    // A Manual Trigger (`graphId`, `triggerNodeId`) or a custom event (`event`, optional `payload`). One object, so MCP gets an object schema.
    blueprintRun: z.strictObject({ graphId: IdSchema.optional(), triggerNodeId: IdSchema.optional(), event: z.string().trim().min(1).max(64).optional(), payload: ScalarValueSchema.optional() })
        .refine(p => p.event === undefined ? p.graphId !== undefined && p.triggerNodeId !== undefined && p.payload === undefined : p.graphId === undefined && p.triggerNodeId === undefined, 'Invalid Blueprint run'),
    blueprintEdit: BlueprintBatchSchema,
    proposalApply: ProposalApplyParamsSchema,
    blueprintInspect: z.strictObject({ sinceRevision: u.optional() }),
    blueprintDebug: BlueprintDebugParamsSchema,
    trackingProbe: TrackingProbeParamsSchema,
    physicsProbe: PhysicsProbeParamsSchema,
    captureFrame: CaptureParamsSchema,
    benchmarkStart: BenchmarkParamsSchema,
    benchmarkStatus: z.strictObject({
        runId: IdSchema
    }),
    benchmarkCancel: z.strictObject({
        runId: IdSchema
    }),
    evidenceRead: z.strictObject({
        evidenceId: IdSchema
    }),
    assetList: z.strictObject({ after: IdSchema.optional() }),
    expressionGet: z.strictObject({ avatarId: IdSchema }),
    expressionSet: z.strictObject({ avatarId: IdSchema, name: ExpressionNameSchema, active: z.boolean() }),
    meshList: z.strictObject({ avatarId: IdSchema }),
    materialList: z.strictObject({ entityId: IdSchema }),
    cameraScreenshot: CameraScreenshotParamsSchema,
    integrationsSet: IntegrationsSetParamsSchema
};
const BlueprintEditResultSchema = z.strictObject({ revision: u, keystrokes: KeystrokeListSchema, heldKeys: HeldCodeListSchema.optional(), devices: DeviceKindListSchema.optional(), youtube: z.literal(true).optional() });
export const ProposalApplyResultSchema = z.strictObject({ revision: u, blueprint: BlueprintEditResultSchema.nullable() });
export type ProposalApplyResult = z.infer<typeof ProposalApplyResultSchema>;
export const ResultSchemas = {
    appStatus: AppStatusSchema,
    sceneInspect: SceneViewSchema,
    scenePatch: z.strictObject({
        revision: u
    }),
    sceneReplace: ShowSceneSchema,
    cameraSelect: z.strictObject({
        revision: u
    }),
    blueprintRun: z.strictObject({ revision: u }),
    blueprintEdit: BlueprintEditResultSchema,
    proposalApply: ProposalApplyResultSchema,
    blueprintInspect: BlueprintInspectSchema,
    blueprintDebug: BlueprintDebugSchema,
    trackingProbe: TrackingProbeSchema,
    physicsProbe: PhysicsProbeSchema,
    captureFrame: CaptureRecordSchema,
    benchmarkStart: BenchmarkRunSchema,
    benchmarkStatus: BenchmarkRunSchema,
    benchmarkCancel: BenchmarkRunSchema,
    evidenceRead: EvidenceManifestSchema,
    assetList: AssetListSchema,
    expressionGet: ExpressionStateSchema,
    expressionSet: ExpressionStateSchema,
    meshList: MeshListSchema,
    materialList: MaterialListSchema,
    cameraScreenshot: CameraScreenshotResultSchema,
    integrationsSet: YouTubeStatusSchema
};
export const MethodSchema = z.enum([
    "appStatus",
    "sceneInspect",
    "scenePatch",
    "sceneReplace",
    "cameraSelect",
    "blueprintRun",
    "blueprintEdit",
    "proposalApply",
    "blueprintInspect",
    "blueprintDebug",
    "trackingProbe",
    "physicsProbe",
    "captureFrame",
    "benchmarkStart",
    "benchmarkStatus",
    "benchmarkCancel",
    "evidenceRead",
    "assetList",
    "expressionGet",
    "expressionSet",
    "meshList",
    "materialList",
    "cameraScreenshot",
    "integrationsSet"
]);
// The MCP input schema of scene_replace: ParamSchemas.sceneReplace without the light budget check.
// The MCP SDK checks the input schema before the tool runs, so the budget check stays in validateCall, which gives the budget message as a structured INVALID_INPUT reply.
export const SceneReplaceInputSchema = z.strictObject({ scene: SceneViewShapeSchema.refine(hasShowOutputs, 'Show requires main and preview outputs'), expectedRevision: u });
export function validateCall(method: unknown, params: unknown): Reply<ValidatedCall> {
    const m = MethodSchema.safeParse(method);
    if (m.success) {
        const p = ParamSchemas[m.data].safeParse(params);
        if (p.success)
            return {
                ok: true,
                data: {
                    method: m.data,
                    params: p.data
                } as ValidatedCall
            };
        const budget = lightBudgetIssue(p.error);
        if (budget) return { ok: false, error: { code: "INVALID_INPUT", message: budget, ids: [] } };
    }
    return {
        ok: false,
        error: {
            code: "INVALID_INPUT",
            message: "Invalid method or parameters",
            ids: []
        }
    };
}
export function requiredCapability(method: keyof AppApi): Capability {
    if (method === "scenePatch" || method === "sceneReplace" || method === "cameraSelect" || method === "blueprintRun" || method === "blueprintEdit" || method === "proposalApply" || method === "expressionSet" || method === "cameraScreenshot" || method === "integrationsSet")
        return "edit";
    if (method === "captureFrame")
        return "capture";
    if (method.startsWith("benchmark"))
        return "benchmark";
    return "read";
}
export const CallSchema = z.strictObject({
    kind: z.literal("call"),
    requestId: IdSchema,
    method: MethodSchema,
    params: z.unknown()
}).refine(v => validateCall(v.method, v.params).ok);
// A flat character-class test: a grouped base64 pattern overflows the V8 regex stack above about 5 MB,
// and the wire union tests a screenshot reply against the capture reply schema too.
const base64 = (maxBytes: number) => z.string().max(Math.ceil(maxBytes / 3) * 4)
    .refine(v => v.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(v))
    .refine(v => v.length * 3 / 4 - (v.endsWith("==") ? 2 : v.endsWith("=") ? 1 : 0) <= maxBytes);
export const CaptureReplyDataSchema = z.strictObject({
    metadata: z.strictObject({
        frame: FrameAppliedSchema,
        width: u.positive().max(1920),
        height: u.positive().max(1080)
    }),
    pngBase64: base64(LIMITS.pngBytes)
});
export const ScreenshotReplyDataSchema = z.strictObject({
    sessionId: IdSchema,
    revision: u,
    cameraId: IdSchema,
    width: z.literal(1920),
    height: z.literal(1080),
    pngBase64: base64(LIMITS.screenshotPngBytes)
});
export const AuthSchema = z.strictObject({
    kind: z.literal("auth"),
    role: z.enum([
        "publisher",
        "operator",
        "renderer"
    ]),
    token: z.string().min(1),
    schemaVersion: z.literal(1),
    outputId: IdSchema.nullable()
});
export const AuthReplySchema = z.strictObject({
    kind: z.literal("authReply"),
    sessionId: IdSchema,
    schemaVersion: z.literal(1),
    capabilities: CapabilitiesSchema
});
export const ReplyEnvelopeSchema = z.strictObject({
    kind: z.literal("reply"),
    requestId: IdSchema,
    result: replySchema(z.unknown())
});
export const FrameEnvelopeSchema = z.strictObject({
    kind: z.literal("frame"),
    frame: RuntimeFrameSchema
});
export const AppliedEnvelopeSchema = z.strictObject({
    kind: z.literal("applied"),
    frame: FrameAppliedSchema
});
export const CaptureRequestSchema = z.strictObject({
    kind: z.literal("captureRequest"),
    requestId: IdSchema,
    params: CaptureParamsSchema
});
export const CaptureReplySchema = z.strictObject({
    kind: z.literal("captureReply"),
    requestId: IdSchema,
    result: replySchema(CaptureReplyDataSchema)
});
export const ScreenshotRequestSchema = z.strictObject({
    kind: z.literal("screenshotRequest"),
    requestId: IdSchema,
    params: CameraScreenshotParamsSchema
});
export const ScreenshotReplySchema = z.strictObject({
    kind: z.literal("screenshotReply"),
    requestId: IdSchema,
    result: replySchema(ScreenshotReplyDataSchema)
});
export const PingPongSchema = z.strictObject({
    kind: z.enum([
        "ping",
        "pong"
    ]),
    requestId: IdSchema
});
export const ClockEnvelopeSchema = z.object({ kind: z.literal("clock"), sessionId: IdSchema, elapsedMs: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER), tracking:TrackingUpdateSchema.optional(), input: InputUpdateSchema.optional() }).strict();
export const WireMessageSchema = z.union([
    ClockEnvelopeSchema,
    AuthSchema,
    AuthReplySchema,
    CallSchema,
    ReplyEnvelopeSchema,
    FrameEnvelopeSchema,
    AppliedEnvelopeSchema,
    DiagnosticsEnvelopeSchema,
    CaptureRequestSchema,
    CaptureReplySchema,
    ScreenshotRequestSchema,
    ScreenshotReplySchema,
    VmcPosesEnvelopeSchema,
    CaptureStatusSchema,
    PingPongSchema
]);
export type WireMessage = z.infer<typeof WireMessageSchema>;
// The byte limit of a clock message (mirrors `clock_byte_limit` in Rust). A clock with tracking, device input, or YouTube events
// uses the large limit: tracking samples, 32 device events with 4 pads, and 8 chat events do not fit the plain limit.
export const clockByteLimit = (clock: { tracking?: unknown; input?: unknown }): number => {
    const has = (key: string) => typeof clock.input === 'object' && clock.input !== null && key in clock.input && (clock.input as Record<string, unknown>)[key] !== undefined;
    return clock.tracking !== undefined || has('devices') || has('youtube') ? LIMITS.trackingClockBytes : LIMITS.clockBytes;
};
export function parseWire(text: string): WireMessage {
    const value: unknown = JSON.parse(text);
    const capture = typeof value === "object" && value !== null && "kind" in value && value.kind === "captureReply";
    const diagnostics = typeof value === "object" && value !== null && "kind" in value && value.kind === "diagnostics";
    const clock = typeof value === "object" && value !== null && "kind" in value && value.kind === "clock";
    const screenshot = typeof value === "object" && value !== null && "kind" in value && value.kind === "screenshotReply";
    if (new TextEncoder().encode(text).length > (clock ? clockByteLimit(value as { tracking?: unknown; input?: unknown }) : capture ? LIMITS.captureEnvelopeBytes : screenshot ? LIMITS.screenshotEnvelopeBytes : diagnostics ? LIMITS.diagnosticsBytes : LIMITS.jsonBytes))
        throw new Error("Message too large");
    return WireMessageSchema.parse(value);
}
export const publicJsonSchemas = Object.fromEntries(Object.entries({
    Id: IdSchema,
    Vec3: Vec3Schema,
    Quat: QuatSchema,
    Backend: BackendSchema,
    Capability: CapabilitySchema,
    ErrorCode: ErrorCodeSchema,
    AppError: AppErrorSchema,
    Transform: TransformSchema,
    EntityBase: EntityBaseSchema,
    SceneEntity: SceneEntitySchema,
    OutputSpec: OutputSpecSchema,
    SceneView: SceneViewSchema,
    PatchOp: PatchOpSchema,
    ScenePatch: ScenePatchSchema,
    BlueprintGraph: BlueprintGraphSchema,
    AssetRecord: AssetRecordSchema,
    ConnectionDescriptor: ConnectionDescriptorSchema,
    RuntimeFrame: RuntimeFrameSchema,
    FrameApplied: FrameAppliedSchema,
    RendererDiagnostics: RendererDiagnosticsSchema,
    DiagnosticsEnvelope: DiagnosticsEnvelopeSchema,
    AppStatus: AppStatusSchema,
    CaptureParams: CaptureParamsSchema,
    CaptureRecord: CaptureRecordSchema,
    BenchmarkParams: BenchmarkParamsSchema,
    BenchmarkRun: BenchmarkRunSchema,
    EvidenceManifest: EvidenceManifestSchema,
    DiagnosticMarker: DiagnosticMarkerSchema,
    Call: CallSchema,
    CaptureReplyData: CaptureReplyDataSchema,
    WireMessage: WireMessageSchema,
    Auth: AuthSchema,
    AuthReply: AuthReplySchema,
    ReplyEnvelope: ReplyEnvelopeSchema,
    FrameEnvelope: FrameEnvelopeSchema,
    AppliedEnvelope: AppliedEnvelopeSchema,
    CaptureRequest: CaptureRequestSchema,
    CaptureReply: CaptureReplySchema,
    CameraNavigation: CameraNavigationSchema,
    CameraSky: CameraSkySchema,
    LightSettings: LightSettingsSchema,
    CameraScreenshotParams: CameraScreenshotParamsSchema,
    CameraScreenshotResult: CameraScreenshotResultSchema,
    ScreenshotRequest: ScreenshotRequestSchema,
    ScreenshotReply: ScreenshotReplySchema,
    PingPong: PingPongSchema,
    VmcPosesEnvelope: VmcPosesEnvelopeSchema
}).map(([key, schema]) => [
    key,
    z.toJSONSchema(schema, {
        unrepresentable: "any"
    })
]));
