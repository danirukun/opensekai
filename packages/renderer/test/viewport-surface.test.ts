import { describe, expect, it } from "vitest";
import { BoxGeometry, Mesh, MeshBasicNodeMaterial, PerspectiveCamera, Scene } from "three/webgpu";
import { makeSmokeScene } from "@opensekai/contracts";
import { clientToNdc, createProxyViewportSurface } from "../src/viewport-surface";
import { createEditorViewport } from "../src/editor-viewport";

describe("viewport-surface", () => {
    it("maps client coordinates to Three.js NDC and rejects zero-sized rects", () => {
        expect(clientToNdc(50, 50, { left: 0, top: 0, width: 0, height: 100 })).toBeNull();
        expect(clientToNdc(10, 20, { left: 10, top: 20, width: 200, height: 100 })).toEqual({ x: -1, y: 1 });
        expect(clientToNdc(110, 70, { left: 10, top: 20, width: 200, height: 100 })).toEqual({ x: 0, y: 0 });
        expect(clientToNdc(210, 120, { left: 10, top: 20, width: 200, height: 100 })).toEqual({ x: 1, y: -1 });
    });

    it("drives createEditorViewport picking and keyboard shortcuts over a proxy surface without DOM", () => {
        const scene = new Scene();
        const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 100);
        camera.position.set(0, 0, 5);
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld(true);
        camera.updateProjectionMatrix();

        const box = new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicNodeMaterial());
        box.position.set(0, 0, 0);
        box.updateMatrixWorld(true);
        scene.add(box);

        const objects = new Map([["prop-1", { root: box, pickable: true }]]);
        const selected: Array<string | null> = [];
        const cycled: number[] = [];
        let focused = 0;

        const surface = createProxyViewportSurface({
            focus() { focused += 1; },
        });
        surface.setRect({ left: 0, top: 0, width: 800, height: 450 });

        const viewport = createEditorViewport(surface, camera, scene, objects, {
            onSelect(id) { selected.push(id); },
            onCommit: async () => ({ ok: true, data: { revision: 2 } }),
            onCycleCamera(dir) { cycled.push(dir); },
        });

        viewport.sync({ scene: makeSmokeScene(), selectedId: null, tool: "translate", enabled: true });

        // Click dead center hits prop-1.
        surface.dispatch("pointerdown", { pointerId: 1, button: 0, pointerType: "mouse", clientX: 400, clientY: 225 });
        surface.dispatch("pointerup", { pointerId: 1, button: 0, pointerType: "mouse", clientX: 400, clientY: 225 });
        expect(focused).toBe(1);
        expect(selected).toEqual(["prop-1"]);

        // Click far corner misses everything -> clears selection.
        surface.dispatch("pointerdown", { pointerId: 2, button: 0, pointerType: "mouse", clientX: 5, clientY: 5 });
        surface.dispatch("pointerup", { pointerId: 2, button: 0, pointerType: "mouse", clientX: 5, clientY: 5 });
        expect(selected).toEqual(["prop-1", null]);

        // Tab and Ctrl+Tab cycle cameras cleanly without DOM keyboard events.
        surface.dispatch("keydown", { key: "Tab", code: "Tab", shiftKey: false, ctrlKey: false, altKey: false, metaKey: false });
        surface.dispatch("keydown", { key: "Tab", code: "Tab", shiftKey: false, ctrlKey: true, altKey: false, metaKey: false });
        expect(cycled).toEqual([1, -1]);

        viewport.dispose();
    });
});
