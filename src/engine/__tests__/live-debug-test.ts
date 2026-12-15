import { LiveTurnTracker } from '../live-debug';

const DT = 0.01;

function feed(tracker: LiveTurnTracker, yawRadS: number, seconds: number) {
  const steps = Math.round(seconds / DT);
  let snap = tracker.snapshot();
  for (let i = 0; i < steps; i++) {
    snap = tracker.push(yawRadS, DT);
  }
  return snap;
}

describe('LiveTurnTracker', () => {
  test('fermo: stato straight, nessuna curva', () => {
    const tracker = new LiveTurnTracker();
    const snap = feed(tracker, 0, 1);
    expect(snap.state).toBe('straight');
    expect(snap.leftTurns + snap.rightTurns).toBe(0);
  });

  test('yaw positivo prolungato: freccia a sinistra, poi conteggio a fine curva', () => {
    const tracker = new LiveTurnTracker();
    feed(tracker, 0, 0.5);
    const during = feed(tracker, 1.0, 2); // 1 rad/s per 2 s ~ 114 gradi
    expect(during.state).toBe('left');
    expect(during.yawRateDegS).toBeGreaterThan(45);
    const after = feed(tracker, 0, 1);
    expect(after.state).toBe('straight');
    expect(after.leftTurns).toBe(1);
    expect(after.rightTurns).toBe(0);
  });

  test('yaw negativo: curva a destra', () => {
    const tracker = new LiveTurnTracker();
    const during = feed(tracker, -1.0, 2);
    expect(during.state).toBe('right');
    feed(tracker, 0, 1);
    expect(tracker.snapshot().rightTurns).toBe(1);
  });

  test('inversione diretta di segno chiude la curva e ne apre una opposta', () => {
    const tracker = new LiveTurnTracker();
    feed(tracker, 1.0, 2);
    const during = feed(tracker, -1.0, 2);
    expect(during.state).toBe('right');
    feed(tracker, 0, 1);
    const snap = tracker.snapshot();
    expect(snap.leftTurns).toBe(1);
    expect(snap.rightTurns).toBe(1);
  });

  test('oscillazioni brevi sotto le soglie non contano', () => {
    const tracker = new LiveTurnTracker();
    feed(tracker, 0.2, 2); // sotto enter (0.35 rad/s), smussato resta sotto
    feed(tracker, 1.0, 0.2); // arco troppo corto
    feed(tracker, 0, 1);
    const snap = tracker.snapshot();
    expect(snap.leftTurns + snap.rightTurns).toBe(0);
  });

  test('reset azzera stato e conteggi', () => {
    const tracker = new LiveTurnTracker();
    feed(tracker, 1.0, 2);
    feed(tracker, 0, 1);
    tracker.reset();
    const snap = tracker.snapshot();
    expect(snap.state).toBe('straight');
    expect(snap.leftTurns).toBe(0);
  });
});
