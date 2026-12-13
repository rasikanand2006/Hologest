import { describe, expect, it } from 'vitest';
import { GestureStateMachine } from '../src/stateMachine.js';

const run = (sm, labels, t0 = 0, dt = 33) => labels.map((l, i) => sm.update(l, t0 + i * dt));

describe('GestureStateMachine', () => {
  it('needs 3 frames in a row to start a hold gesture', () => {
    const sm = new GestureStateMachine();
    const out = run(sm, ['fist', 'fist', 'fist']);
    expect(out.map((o) => o.state)).toEqual(['none', 'none', 'fist']);
  });

  it('ignores a single wrong frame (hysteresis)', () => {
    const sm = new GestureStateMachine();
    const out = run(sm, ['pinch', 'pinch', 'pinch', 'none', 'pinch', 'pinch']);
    expect(out.every((o, i) => i < 2 || o.state === 'pinch')).toBe(true);
  });

  it('ends a hold gesture after 4 missing frames', () => {
    const sm = new GestureStateMachine();
    const out = run(sm, ['fist', 'fist', 'fist', 'none', 'none', 'none', 'none']);
    expect(out[5].state).toBe('fist');
    expect(out[6].state).toBe('none');
  });

  it('switches between hold gestures', () => {
    const sm = new GestureStateMachine();
    const out = run(sm, ['fist', 'fist', 'fist', 'spread', 'spread', 'spread', 'spread', 'spread']);
    expect(out[out.length - 1].state).toBe('spread');
  });

  it('fires one swipe event, then waits for the cooldown', () => {
    const sm = new GestureStateMachine();
    const out = run(sm, ['swipe_left', 'swipe_left', 'swipe_left', 'swipe_left', 'swipe_left']);
    expect(out.filter((o) => o.event === 'swipe_left')).toHaveLength(1);
    const later = sm.update('swipe_right', 2000);
    const later2 = sm.update('swipe_right', 2033);
    expect([later.event, later2.event]).toContain('swipe_right');
  });

  it('a single swipe frame is not enough', () => {
    const sm = new GestureStateMachine();
    const out = run(sm, ['swipe_left', 'none', 'none']);
    expect(out.some((o) => o.event)).toBe(false);
  });

  it('no swipes while pinching (dragging)', () => {
    const sm = new GestureStateMachine();
    const out = run(sm, ['pinch', 'pinch', 'pinch', 'swipe_left', 'swipe_left']);
    expect(out.some((o) => o.event)).toBe(false);
  });

  it('reports how long a gesture is held', () => {
    const sm = new GestureStateMachine();
    run(sm, ['open_palm', 'open_palm', 'open_palm', 'open_palm'], 0, 100);
    expect(sm.heldFor(300)).toBe(100);
  });
});
