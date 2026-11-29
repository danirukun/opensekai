import { describe, expect, it } from "vitest";
import { Object3D, PerspectiveCamera } from "three/webgpu";
import { captureWebLayerSnapshot, type WebScreenPlan } from "../src/web-screen";

describe("web-screen snapshot", () => {
    it("serializes camera and screen world matrices into plain JSON-safe arrays", () => {
        const camera = new PerspectiveCamera(45, 16 / 9, 0.1, 100);
        camera.position.set(1, 2, 5);
        camera.lookAt(0, 1, 0);
        camera.updateMatrixWorld(true);
        camera.updateProjectionMatrix();

        const root = new Object3D();
        root.position.set(0.5, 1.2, -1);
        root.scale.set(2, 2, 2);
        root.updateMatrixWorld(true);

        const plans: WebScreenPlan[] = [
            { entityId: "web-1", href: "https://example.com/", width: 1280, height: 720, onTop: false, visible: true },
            { entityId: "web-missing", href: "https://example.com/2", width: 800, height: 600, onTop: true, visible: true },
        ];

        const snapshot = captureWebLayerSnapshot({
            plans,
            root: id => (id === "web-1" ? root : undefined),
            camera,
            width: 1920,
            height: 1080,
            selectedId: "web-1",
        });

        expect(snapshot.width).toBe(1920);
        expect(snapshot.height).toBe(1080);
        expect(snapshot.near).toBeCloseTo(0.1);
        expect(snapshot.selectedId).toBe("web-1");
        expect(snapshot.projectionMatrix).toEqual([...camera.projectionMatrix.elements]);
        expect(snapshot.matrixWorldInverse).toEqual([...camera.matrixWorldInverse.elements]);
        expect(snapshot.screens).toHaveLength(1);
        expect(snapshot.screens[0]).toEqual({
            entityId: "web-1",
            matrixWorld: [...root.matrixWorld.elements],
            visible: true,
        });
    });
});
