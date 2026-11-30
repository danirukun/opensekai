import { failure } from "./apply-frame";

export function createCapturePolicy() {
    let last = -Infinity;
    return {
        reserve(now: number) {
            if (now - last < 1000) throw failure("RATE_LIMITED", "Capture rate limit");
            last = now;
        },
        checkBytes(bytes: number) {
            if (bytes > 2 * 1024 * 1024) throw failure("INVALID_INPUT", "Diagnostic PNG exceeds 2 MiB");
        }
    };
}

export async function readPng(canvas: HTMLCanvasElement | OffscreenCanvas): Promise<Uint8Array> {
    const blob = typeof OffscreenCanvas !== "undefined" && canvas instanceof OffscreenCanvas
        ? await canvas.convertToBlob({ type: "image/png" })
        : await new Promise<Blob>((resolve, reject) => {
            (canvas as HTMLCanvasElement).toBlob(value => {
                if (value) resolve(value);
                else reject(failure("UNAVAILABLE", "PNG readback failed"));
            }, "image/png");
        });
    if (blob.size > 2 * 1024 * 1024) throw failure("INVALID_INPUT", "Diagnostic PNG exceeds 2 MiB");
    return new Uint8Array(await blob.arrayBuffer());
}
