export interface ViewportRect {
    left: number;
    top: number;
    width: number;
    height: number;
}

export interface ViewportPointerEvent {
    pointerId: number;
    button: number;
    pointerType: string;
    clientX: number;
    clientY: number;
    preventDefault?: () => void;
}

export interface ViewportWheelEvent {
    deltaY: number;
    deltaMode: number;
    preventDefault?: () => void;
}

export interface ViewportKeyEvent {
    key: string;
    code: string;
    shiftKey: boolean;
    ctrlKey: boolean;
    altKey: boolean;
    metaKey: boolean;
    preventDefault?: () => void;
}

export interface ViewportMouseEvent {
    button: number;
    clientX: number;
    clientY: number;
    isTrusted: boolean;
    preventDefault?: () => void;
    stopPropagation?: () => void;
}

export interface ViewportEventMap {
    pointerdown: ViewportPointerEvent;
    pointermove: ViewportPointerEvent;
    pointerup: ViewportPointerEvent;
    pointercancel: ViewportPointerEvent;
    lostpointercapture: ViewportPointerEvent;
    mousedown: ViewportMouseEvent;
    contextmenu: ViewportMouseEvent;
    wheel: ViewportWheelEvent;
    keydown: ViewportKeyEvent;
    keyup: ViewportKeyEvent;
    blur: Record<string, never>;
    windowblur: Record<string, never>;
}

export interface ViewportSurface {
    readonly domCanvas: HTMLCanvasElement | null;
    on<K extends keyof ViewportEventMap>(type: K, handler: (event: ViewportEventMap[K]) => void, options?: AddEventListenerOptions): () => void;
    rect(): ViewportRect;
    focus(): void;
    setPointerCapture(pointerId: number): void;
    releasePointerCapture(pointerId: number): void;
    dispatchContextMenu(clientX: number, clientY: number): void;
    requestFrame(step: (time: number) => void): number;
    cancelFrame(id: number): void;
}

export interface ProxySurfaceActions {
    focus?(): void;
    setPointerCapture?(pointerId: number): void;
    releasePointerCapture?(pointerId: number): void;
    dispatchContextMenu?(clientX: number, clientY: number): void;
}

export interface ProxyViewportSurface extends ViewportSurface {
    setRect(rect: ViewportRect): void;
    dispatch<K extends keyof ViewportEventMap>(type: K, event: ViewportEventMap[K]): void;
}

export function clientToNdc(clientX: number, clientY: number, rect: ViewportRect): { x: number; y: number } | null {
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
        x: ((clientX - rect.left) / rect.width) * 2 - 1,
        y: -((clientY - rect.top) / rect.height) * 2 + 1,
    };
}

export function isViewportSurface(value: HTMLCanvasElement | ViewportSurface): value is ViewportSurface {
    return typeof (value as ViewportSurface).rect === "function" && typeof (value as ViewportSurface).on === "function";
}

export function createDomViewportSurface(canvas: HTMLCanvasElement): ViewportSurface {
    const view = canvas.ownerDocument.defaultView;
    return {
        domCanvas: canvas,
        on(type, handler, options) {
            if (type === "windowblur") {
                if (!view) return () => {};
                const listener = () => handler({} as ViewportEventMap[typeof type]);
                view.addEventListener("blur", listener);
                return () => view.removeEventListener("blur", listener);
            }
            const listener = handler as unknown as EventListener;
            canvas.addEventListener(type, listener, options);
            return () => canvas.removeEventListener(type, listener, options);
        },
        rect() {
            const box = canvas.getBoundingClientRect();
            return { left: box.left, top: box.top, width: box.width, height: box.height };
        },
        focus() {
            canvas.focus();
        },
        setPointerCapture(pointerId) {
            canvas.setPointerCapture(pointerId);
        },
        releasePointerCapture(pointerId) {
            canvas.releasePointerCapture(pointerId);
        },
        dispatchContextMenu(clientX, clientY) {
            canvas.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX, clientY, button: 2 }));
        },
        requestFrame(step) {
            return view ? view.requestAnimationFrame(step) : Number(setTimeout(() => step(performance.now()), 16));
        },
        cancelFrame(id) {
            if (view) view.cancelAnimationFrame(id);
            else clearTimeout(id);
        },
    };
}

export function createProxyViewportSurface(actions: ProxySurfaceActions = {}): ProxyViewportSurface {
    let bounds: ViewportRect = { left: 0, top: 0, width: 0, height: 0 };
    const listeners = new Map<keyof ViewportEventMap, Set<(event: never) => void>>();
    const raf = typeof globalThis.requestAnimationFrame === "function" ? globalThis.requestAnimationFrame.bind(globalThis) : null;
    const caf = typeof globalThis.cancelAnimationFrame === "function" ? globalThis.cancelAnimationFrame.bind(globalThis) : null;
    return {
        domCanvas: null,
        on(type, handler) {
            let set = listeners.get(type);
            if (!set) {
                set = new Set();
                listeners.set(type, set);
            }
            set.add(handler as (event: never) => void);
            return () => { set.delete(handler as (event: never) => void); };
        },
        rect: () => bounds,
        focus: () => { actions.focus?.(); },
        setPointerCapture: pointerId => { actions.setPointerCapture?.(pointerId); },
        releasePointerCapture: pointerId => { actions.releasePointerCapture?.(pointerId); },
        dispatchContextMenu: (clientX, clientY) => { actions.dispatchContextMenu?.(clientX, clientY); },
        requestFrame: step => raf ? raf(step) : Number(setTimeout(() => step(performance.now()), 16)),
        cancelFrame: id => { if (caf) caf(id); else clearTimeout(id); },
        setRect(next) { bounds = next; },
        dispatch(type, event) {
            const set = listeners.get(type);
            if (!set) return;
            for (const handler of [...set]) (handler as (value: typeof event) => void)(event);
        },
    };
}
