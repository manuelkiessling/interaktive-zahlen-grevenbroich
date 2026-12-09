/**
 * Steering input from the keyboard, a virtual stick (touch, pen or mouse; also: drag anywhere on the map with the
 * mouse) and, only after the reader asks for it, the tilt of the phone. All of them end in one value { x, y } in
 * -1…1: x > 0 turns right, y > 0 climbs.
 */
import type { Input } from './flight';

export type Controls = {
  input: () => Input;
  tilt: { enable: () => Promise<string | null>; disable: () => void; active: () => boolean };
  dispose: () => void;
};

/**
 * No zoom by double tap. Safari on the iPhone zooms on two quick taps even where touch-action forbids it (on the
 * stick, for instance), and the flight cannot be zoomed out again. So a second tap within DOUBLE_TAP ms is cancelled
 * at its end; that also cancels the click the browser would make of it, so a button is clicked here instead (quick
 * taps on + still count). Fields to type in or choose from are left alone. The stick and the map work with pointer
 * events, which cancelling does not touch.
 */
export const DOUBLE_TAP = 350;
export function blockDoubleTapZoom(root: HTMLElement, now: () => number = () => performance.now()) {
  let last = -Infinity;
  const onEnd = (e: Event) => {
    if ((e as TouchEvent).touches?.length) return;
    const t = now();
    const target = e.target instanceof Element ? e.target : null;
    if (t - last < DOUBLE_TAP && !target?.closest('input, select, textarea, a, [contenteditable]')) {
      e.preventDefault();
      target?.closest('button')?.click();
    }
    last = t;
  };
  root.addEventListener('touchend', onEnd, { passive: false });
  return () => root.removeEventListener('touchend', onEnd);
}

const clamp = (v: number) => Math.max(-1, Math.min(1, v));
const dead = (v: number, d = 0.08) => (Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d));

export function createControls(stickEl: HTMLElement, knob: HTMLElement, canvas: HTMLElement): Controls {
  const keys = new Set<string>();
  const onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, dialog, .panel')) return;
    const k = e.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's'].includes(k)) {
      if (e.type === 'keydown') keys.add(k);
      else keys.delete(k);
      e.preventDefault();
    }
  };
  const clear = () => keys.clear();
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  window.addEventListener('blur', clear);

  // virtual stick
  let stick = { x: 0, y: 0 };
  let stickId: number | null = null;
  const RADIUS = () => stickEl.getBoundingClientRect().width / 2 - 8;
  const moveStick = (e: PointerEvent) => {
    const r = stickEl.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy);
    const max = RADIUS();
    const k = len > max ? max / len : 1;
    knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    // like the stick in a plane: pushed up (forward) = nose down, pulled down (back) = nose up
    stick = { x: dead(clamp(dx / max)), y: dead(clamp(dy / max)) };
  };
  const releaseStick = () => {
    stickId = null;
    stick = { x: 0, y: 0 };
    knob.style.transform = '';
    stickEl.classList.remove('held');
  };
  stickEl.addEventListener('pointerdown', (e) => {
    stickId = e.pointerId;
    stickEl.setPointerCapture(e.pointerId);
    stickEl.classList.add('held');
    moveStick(e);
    e.preventDefault();
  });
  stickEl.addEventListener('pointermove', (e) => e.pointerId === stickId && moveStick(e));
  stickEl.addEventListener('pointerup', releaseStick);
  stickEl.addEventListener('pointercancel', releaseStick);

  // mouse drag on the map: the point where the button went down is the centre of an invisible stick
  let drag: { id: number; x0: number; y0: number } | null = null;
  let dragIn = { x: 0, y: 0 };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    // the same as the stick: drag up = nose down, drag down = nose up
    dragIn = { x: dead(clamp((e.clientX - drag.x0) / 120)), y: dead(clamp((e.clientY - drag.y0) / 120)) };
  });
  const endDrag = () => {
    drag = null;
    dragIn = { x: 0, y: 0 };
    canvas.classList.remove('dragging');
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  // tilt, only after a tap on the button (iOS asks for permission then)
  let tiltOn = false;
  let tiltIn = { x: 0, y: 0 };
  let zero: { b: number; g: number } | null = null;
  let gotEvent = false;
  const onOrient = (e: DeviceOrientationEvent) => {
    if (e.beta == null || e.gamma == null) return;
    gotEvent = true;
    const angle = (screen.orientation?.angle ?? 0) % 360;
    // in landscape the axes swap
    let fwd = e.beta;
    let side = e.gamma;
    if (angle === 90) [fwd, side] = [-e.gamma, e.beta];
    else if (angle === 270 || angle === -90) [fwd, side] = [e.gamma, -e.beta];
    if (!zero) zero = { b: fwd, g: side };
    // like the stick in a plane: top edge away from you = nose down, towards you = nose up
    tiltIn = { x: dead(clamp((side - zero.g) / 25), 0.12), y: dead(clamp((fwd - zero.b) / 20), 0.12) };
  };
  const tilt = {
    async enable(): Promise<string | null> {
      const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
      if (!DOE) return 'Dieses Gerät meldet keine Neigung.';
      if (typeof DOE.requestPermission === 'function') {
        try {
          if ((await DOE.requestPermission()) !== 'granted') return 'Die Neigung darf die Seite nicht lesen (Erlaubnis abgelehnt).';
        } catch {
          return 'Die Neigung ließ sich nicht einschalten.';
        }
      }
      zero = null;
      gotEvent = false;
      window.addEventListener('deviceorientation', onOrient);
      tiltOn = true;
      await new Promise((r) => setTimeout(r, 700));
      if (!gotEvent) {
        tilt.disable();
        return 'Dieses Gerät oder dieser Server gibt die Neigung nicht frei. Bitte den Steuerknüppel nutzen.';
      }
      return null;
    },
    disable() {
      window.removeEventListener('deviceorientation', onOrient);
      tiltOn = false;
      tiltIn = { x: 0, y: 0 };
    },
    active: () => tiltOn,
  };

  return {
    input() {
      let x = 0;
      let y = 0;
      if (keys.has('arrowleft') || keys.has('a')) x -= 1;
      if (keys.has('arrowright') || keys.has('d')) x += 1;
      // like the stick in a plane, as all the other inputs: up/W pushes the nose down, down/S pulls it up
      if (keys.has('arrowup') || keys.has('w')) y -= 1;
      if (keys.has('arrowdown') || keys.has('s')) y += 1;
      return { x: clamp(x + stick.x + dragIn.x + tiltIn.x), y: clamp(y + stick.y + dragIn.y + tiltIn.y) };
    },
    tilt,
    dispose() {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', clear);
      tilt.disable();
    },
  };
}
