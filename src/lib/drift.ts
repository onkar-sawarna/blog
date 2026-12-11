// Drift. Hold to steer a mark into the circles. Diamonds end the run.
// The chain is the game: catch another circle before it cools, or the points fall back to one.

const ACCEL = 2200;
const MAX_SPEED = 560;
const DAMP = 0.78;
const SHIP_R = 8;
const ORB_R = 11;
const HAZARD_R = 12;
const CHAIN_MS = 1600;
const CATCH_PAD = 8;

type Kind = 'orb' | 'hazard';

type Body = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  kind: Kind;
  age: number;
};

type Pop = { x: number; y: number; age: number };

type Mode = 'ready' | 'run' | 'over';

type Colors = {
  ink: string;
  accent: string;
  warm: string;
  rule: string;
};

export type DriftEls = {
  root: HTMLElement;
  canvas: HTMLCanvasElement;
  score: HTMLElement;
  combo: HTMLElement;
  chain: HTMLElement;
  best: HTMLElement;
  veil: HTMLElement;
  veilScore: HTMLElement;
  veilLine: HTMLElement;
  go: HTMLButtonElement;
  live: HTMLElement;
};

export function mountDrift(els: DriftEls): () => void {
  const ctx = els.canvas.getContext('2d');
  if (!ctx) return () => {};

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const keys = new Set<string>();
  let mode: Mode = 'ready';
  let w = 1;
  let h = 1;
  let ship = { x: 0, y: 0, vx: 0, vy: 0 };
  let bodies: Body[] = [];
  let pops: Pop[] = [];
  let trail: Array<{ x: number; y: number }> = [];
  let holding = false;
  let pointer: { x: number; y: number } | null = null;
  let score = 0;
  let combo = 0;
  let lastCatch = 0;
  let best = readBest();
  let spawnIn = 0.4;
  let flash = 0;
  let raf = 0;
  let last = performance.now();
  let colors = readColors();

  const localPoint = (event: PointerEvent) => {
    const rect = els.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const paintHud = () => {
    els.score.textContent = String(score);
    els.combo.textContent = combo > 1 ? `x${combo}` : '';
    els.best.textContent = `Best ${best}`;
    const hot = combo > 0 && mode === 'run';
    els.chain.hidden = !hot;
    if (hot) {
      const left = 1 - (performance.now() - lastCatch) / CHAIN_MS;
      els.chain.style.setProperty('--chain', String(Math.max(0, Math.min(1, left))));
    }
  };

  const resetField = () => {
    ship = { x: w / 2, y: h / 2, vx: 0, vy: 0 };
    bodies = [];
    pops = [];
    trail = [];
    score = 0;
    combo = 0;
    lastCatch = 0;
    flash = 0;
    spawnIn = 0.35;
    for (let i = 0; i < 5; i++) bodies.push(makeBody('orb', true));
  };

  let bestBeforeRun = best;

  const showVeil = (over: boolean) => {
    els.veil.hidden = false;
    els.go.textContent = over ? 'Again' : 'Start';
    if (!over) {
      els.veilScore.hidden = true;
      els.veilScore.textContent = '';
      els.veilLine.textContent = 'Hold to steer into the circles.';
      return;
    }
    const beaten = score > bestBeforeRun;
    els.veilScore.hidden = false;
    els.veilScore.textContent = String(score);
    if (score === 0) els.veilLine.textContent = 'Diamonds end the run.';
    else if (beaten) els.veilLine.textContent = `New best, ${score}.`;
    else els.veilLine.textContent = `Best ${best}.`;
  };

  const start = () => {
    if (mode === 'run') return;
    bestBeforeRun = best;
    resetField();
    mode = 'run';
    els.veil.hidden = true;
    els.live.textContent = 'Running.';
    paintHud();
  };

  const finish = () => {
    if (mode !== 'run') return;
    mode = 'over';
    combo = 0;
    flash = 0.35;
    if (score > best) {
      best = score;
      writeBest(best);
    }
    paintHud();
    showVeil(true);
    els.live.textContent = `Run over. Score ${score}. Best ${best}.`;
    els.go.focus();
  };

  const resize = () => {
    const rect = els.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = Math.max(1, rect.width);
    h = Math.max(1, rect.height);
    els.canvas.width = Math.round(w * dpr);
    els.canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (mode === 'ready' && bodies.length === 0) resetField();
    ship.x = Math.min(Math.max(ship.x, SHIP_R), w - SHIP_R);
    ship.y = Math.min(Math.max(ship.y, SHIP_R), h - SHIP_R);
  };

  const thrust = (dt: number) => {
    let ax = 0;
    let ay = 0;
    if (keys.has('arrowleft') || keys.has('a')) ax -= 1;
    if (keys.has('arrowright') || keys.has('d')) ax += 1;
    if (keys.has('arrowup') || keys.has('w')) ay -= 1;
    if (keys.has('arrowdown') || keys.has('s')) ay += 1;
    if (holding && pointer) {
      const dx = pointer.x - ship.x;
      const dy = pointer.y - ship.y;
      const dist = Math.hypot(dx, dy);
      // A finger sitting on the ship should coast, not buzz.
      if (dist > 20) {
        ax += dx / dist;
        ay += dy / dist;
      }
    }
    const mag = Math.hypot(ax, ay);
    if (mag > 0) {
      ship.vx += (ax / mag) * ACCEL * dt;
      ship.vy += (ay / mag) * ACCEL * dt;
    }
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > MAX_SPEED) {
      ship.vx = (ship.vx / speed) * MAX_SPEED;
      ship.vy = (ship.vy / speed) * MAX_SPEED;
    }
  };

  const tick = (dt: number) => {
    if (w < 20 || h < 20) return;
    if (mode === 'run') {
      thrust(dt);
      ship.vx *= Math.exp(-DAMP * dt);
      ship.vy *= Math.exp(-DAMP * dt);
      ship.x += ship.vx * dt;
      ship.y += ship.vy * dt;
      bounceShip();
      if (!reduce) {
        trail.push({ x: ship.x, y: ship.y });
        if (trail.length > 14) trail.shift();
      }
      spawnIn -= dt;
      if (spawnIn <= 0) {
        spawnIn = Math.max(0.28, 0.72 - score * 0.012);
        const hazard = score >= 3 && Math.random() < Math.min(0.55, (score - 2) / 18);
        const kind: Kind = hazard ? 'hazard' : 'orb';
        const cap = kind === 'hazard' ? 5 : 9;
        if (bodies.filter((body) => body.kind === kind).length < cap) {
          bodies.push(makeBody(kind, false));
        }
      }
    }
    const moving = mode === 'run' || (mode === 'ready' && !reduce);
    if (moving) {
      for (const body of bodies) {
        body.age += dt;
        body.x += body.vx * dt;
        body.y += body.vy * dt;
        bounce(body);
      }
      bodies = bodies.filter((body) => body.age < (body.kind === 'hazard' ? 12 : 9));
      if (mode === 'ready' && bodies.length < 5) bodies.push(makeBody('orb', true));
    }
    if (mode === 'run') {
      for (let i = bodies.length - 1; i >= 0; i--) {
        const body = bodies[i];
        const dist = Math.hypot(body.x - ship.x, body.y - ship.y);
        if (body.kind === 'orb' && dist < SHIP_R + body.r + CATCH_PAD) {
          bodies.splice(i, 1);
          const now = performance.now();
          combo = now - lastCatch < CHAIN_MS ? combo + 1 : 1;
          lastCatch = now;
          score += combo;
          if (!reduce) pops.push({ x: body.x, y: body.y, age: 0 });
          paintHud();
        } else if (body.kind === 'hazard' && dist < SHIP_R + body.r - 1) {
          finish();
          return;
        }
      }
      if (combo > 0 && performance.now() - lastCatch > CHAIN_MS) {
        combo = 0;
        paintHud();
      }
    }
    for (const pop of pops) pop.age += dt;
    pops = pops.filter((pop) => pop.age < 0.28);
    if (flash > 0) flash = Math.max(0, flash - dt);
    if (mode === 'run') paintHud();
  };

  const draw = () => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = colors.rule;
    for (let x = 16; x < w; x += 28) {
      for (let y = 16; y < h; y += 28) ctx.fillRect(x, y, 1.2, 1.2);
    }
    if (!reduce) {
      for (let i = 0; i < trail.length; i++) {
        const point = trail[i];
        const t = (i + 1) / trail.length;
        ctx.globalAlpha = t * 0.45;
        ctx.fillStyle = colors.ink;
        ctx.fillRect(point.x - 1.4, point.y - 1.4, 2.8, 2.8);
      }
      ctx.globalAlpha = 1;
    }
    for (const body of bodies) {
      if (body.kind === 'orb') {
        ctx.beginPath();
        ctx.fillStyle = colors.accent;
        ctx.arc(body.x, body.y, body.r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.save();
        ctx.translate(body.x, body.y);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = colors.warm;
        const s = body.r * 1.35;
        ctx.fillRect(-s / 2, -s / 2, s, s);
        ctx.restore();
      }
    }
    for (const pop of pops) {
      const t = pop.age / 0.28;
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = colors.accent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pop.x, pop.y, ORB_R + t * 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    drawShip();
    if (flash > 0 && !reduce) {
      ctx.strokeStyle = colors.warm;
      ctx.globalAlpha = Math.min(1, flash * 2.2);
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
      ctx.globalAlpha = 1;
    }
  };

  const drawShip = () => {
    const speed = Math.hypot(ship.vx, ship.vy);
    let ang = -Math.PI / 2;
    if (speed > 24) ang = Math.atan2(ship.vy, ship.vx);
    else if (holding && pointer) ang = Math.atan2(pointer.y - ship.y, pointer.x - ship.x);
    ctx.save();
    ctx.translate(ship.x, ship.y);
    ctx.rotate(ang);
    ctx.fillStyle = colors.ink;
    ctx.beginPath();
    ctx.moveTo(13, 0);
    ctx.lineTo(-10, 7.5);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-10, -7.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  const frame = (now: number) => {
    const dt = Math.min(0.034, (now - last) / 1000);
    last = now;
    colors = readColors();
    tick(dt);
    draw();
    raf = requestAnimationFrame(frame);
  };

  function bounceShip() {
    if (ship.x < SHIP_R) {
      ship.x = SHIP_R;
      ship.vx = Math.abs(ship.vx) * 0.82;
    } else if (ship.x > w - SHIP_R) {
      ship.x = w - SHIP_R;
      ship.vx = -Math.abs(ship.vx) * 0.82;
    }
    if (ship.y < SHIP_R) {
      ship.y = SHIP_R;
      ship.vy = Math.abs(ship.vy) * 0.82;
    } else if (ship.y > h - SHIP_R) {
      ship.y = h - SHIP_R;
      ship.vy = -Math.abs(ship.vy) * 0.82;
    }
  }

  function bounce(body: Body) {
    if (body.x < body.r) {
      body.x = body.r;
      body.vx = Math.abs(body.vx);
    } else if (body.x > w - body.r) {
      body.x = w - body.r;
      body.vx = -Math.abs(body.vx);
    }
    if (body.y < body.r) {
      body.y = body.r;
      body.vy = Math.abs(body.vy);
    } else if (body.y > h - body.r) {
      body.y = h - body.r;
      body.vy = -Math.abs(body.vy);
    }
  }

  function makeBody(kind: Kind, gentle: boolean): Body {
    const r = kind === 'orb' ? ORB_R : HAZARD_R;
    let x = r;
    let y = r;
    for (let attempt = 0; attempt < 8; attempt++) {
      const edge = Math.floor(Math.random() * 4);
      if (edge === 0) {
        x = r + 1;
        y = r + Math.random() * (h - r * 2);
      } else if (edge === 1) {
        x = w - r - 1;
        y = r + Math.random() * (h - r * 2);
      } else if (edge === 2) {
        x = r + Math.random() * (w - r * 2);
        y = r + 1;
      } else {
        x = r + Math.random() * (w - r * 2);
        y = h - r - 1;
      }
      if (Math.hypot(x - ship.x, y - ship.y) > 150) break;
    }
    const tx = w * (0.2 + Math.random() * 0.6);
    const ty = h * (0.2 + Math.random() * 0.6);
    const ang = Math.atan2(ty - y, tx - x);
    const ramp = 1 + Math.min(0.85, score * 0.02);
    const base = kind === 'orb' ? 46 + Math.random() * 36 : 120 + Math.random() * 80;
    const speed = (gentle ? base * 0.55 : base) * (gentle ? 1 : ramp);
    return { x, y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, r, kind, age: 0 };
  }

  const stage = els.canvas.parentElement ?? els.canvas;
  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    stage.setPointerCapture(event.pointerId);
    holding = true;
    pointer = localPoint(event);
    if (mode !== 'run') start();
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!holding) return;
    pointer = localPoint(event);
  };
  const onPointerUp = (event: PointerEvent) => {
    holding = false;
    pointer = null;
    if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
  };
  const onVeil = () => start();
  const onKeyDown = (event: KeyboardEvent) => {
    if (typing(event.target)) return;
    const key = event.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's'].includes(key)) {
      if (mode !== 'run') return;
      event.preventDefault();
      keys.add(key);
    }
  };
  const onKeyUp = (event: KeyboardEvent) => {
    keys.delete(event.key.toLowerCase());
  };
  const onTheme = () => {
    colors = readColors();
  };

  stage.addEventListener('pointerdown', onPointerDown);
  stage.addEventListener('pointermove', onPointerMove);
  stage.addEventListener('pointerup', onPointerUp);
  stage.addEventListener('pointercancel', onPointerUp);
  els.veil.addEventListener('click', onVeil);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
  const themeObs = new MutationObserver(onTheme);
  themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const resizeObs = new ResizeObserver(resize);
  resizeObs.observe(els.canvas);

  els.best.textContent = `Best ${best}`;
  showVeil(false);
  paintHud();
  resize();
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    stage.removeEventListener('pointerdown', onPointerDown);
    stage.removeEventListener('pointermove', onPointerMove);
    stage.removeEventListener('pointerup', onPointerUp);
    stage.removeEventListener('pointercancel', onPointerUp);
    els.veil.removeEventListener('click', onVeil);
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('keyup', onKeyUp);
    themeObs.disconnect();
    resizeObs.disconnect();
  };
}

function typing(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT')
  );
}

function readColors(): Colors {
  const style = getComputedStyle(document.documentElement);
  const pick = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    ink: pick('--ink', '#161616'),
    accent: pick('--accent', '#1A3D32'),
    warm: pick('--accent-warm', '#B33A1A'),
    rule: pick('--rule', '#E0E0DC'),
  };
}

function readBest(): number {
  try {
    const n = Number(localStorage.getItem('drift-best'));
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

function writeBest(n: number) {
  try {
    localStorage.setItem('drift-best', String(n));
  } catch {
    // Private mode can reject the write. The run still ends on screen.
  }
}
