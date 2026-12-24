// Keyboard and mouse input controller: movement, vehicle controls, orbit camera drag, and hotkeys.

export class InputController {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.keys = new Set();
    this.jumpPressed = false;
    this.dragging = false;
    this.lastMouseX = 0;
    this.lastMouseY = 0;
    this.cameraDeltaYaw = 0;
    this.cameraDeltaPitch = 0;
    this.zoomDelta = 0;

    window.addEventListener('keydown', (e) => this.#onKeyDown(e));
    window.addEventListener('keyup', (e) => this.#onKeyUp(e));
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      this.dragging = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.callbacks.onUserGesture?.();
    });

    window.addEventListener('mouseup', () => {
      this.dragging = false;
    });

    window.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === this.canvas) {
        this.cameraDeltaYaw -= e.movementX * 0.0042;
        this.cameraDeltaPitch += e.movementY * 0.0032;
      } else if (this.dragging) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.cameraDeltaYaw -= dx * 0.0055;
        this.cameraDeltaPitch += dy * 0.0042;
      }
    });

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoomDelta += Math.sign(e.deltaY) * 1.4;
    }, { passive: false });
  }

  #onKeyDown(e) {
    const code = e.code;
    this.callbacks.onUserGesture?.();
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(code)) {
      e.preventDefault();
    }
    const wasDown = this.keys.has(code);
    this.keys.add(code);
    if (wasDown) return;

    if (code === 'Space') this.jumpPressed = true;
    else if (code === 'KeyE') this.callbacks.onInteract?.();
    else if (code === 'KeyM') this.callbacks.onToggleAtlas?.();
    else if (code === 'Escape') this.callbacks.onEscape?.();
    else if (code === 'Tab') this.callbacks.onCycleTask?.();
    else if (code === 'KeyT') this.callbacks.onAdvanceTime?.();
    else if (code === 'KeyV') this.callbacks.onCycleCamera?.();
  }

  #onKeyUp(e) {
    this.keys.delete(e.code);
  }

  sampleFrameInput() {
    const frame = {
      forward: this.keys.has('KeyW') || this.keys.has('ArrowUp'),
      backward: this.keys.has('KeyS') || this.keys.has('ArrowDown'),
      left: this.keys.has('KeyA') || this.keys.has('ArrowLeft'),
      right: this.keys.has('KeyD') || this.keys.has('ArrowRight'),
      boost: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      jump: this.keys.has('Space'),
      jumpPressed: this.jumpPressed,
      cameraDeltaYaw: this.cameraDeltaYaw,
      cameraDeltaPitch: this.cameraDeltaPitch,
      zoomDelta: this.zoomDelta,
    };
    this.jumpPressed = false;
    this.cameraDeltaYaw = 0;
    this.cameraDeltaPitch = 0;
    this.zoomDelta = 0;
    return frame;
  }
}
