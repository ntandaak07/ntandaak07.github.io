import * as THREE from 'three';

export interface SettleEvent {
  amount: number;
  from: string;
  op: string;
  retried: boolean;
}

export interface SceneOptions {
  reduced: boolean;
  onSettle: (e: SettleEvent) => void;
  onFail: (from: string, op: string) => void;
}

export interface SceneApi {
  setProgress(p: number): void;
  setActive(on: boolean): void;
  intro(): void;
}

const PAPER = new THREE.Color('#ede9e0');
const ACCENT = new THREE.Color('#ff5b1f');
const MUTED = new THREE.Color('#8a877f');
const OK = new THREE.Color('#7cc48a');

const DEVICES = ['PostgreSQL', 'Java', 'React', 'React Native', 'Google Maps', 'TypeScript', 'Spring Boot', 'Kotlin', 'Python', 'Angular', 'Tailwind'];

function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.18, 'rgba(255,255,255,0.85)');
  r.addColorStop(0.45, 'rgba(255,255,255,0.18)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function ringTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.strokeStyle = 'rgba(255,255,255,1)';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(64, 64, 58, 0, Math.PI * 2);
  g.stroke();
  return new THREE.CanvasTexture(c);
}

function labelTexture(text: string): { tex: THREE.Texture; aspect: number } {
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  const font = '500 34px "JetBrains Mono Variable", ui-monospace, monospace';
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 8;
  c.width = w;
  c.height = 48;
  g.font = font;
  g.fillStyle = 'rgba(237,233,224,0.75)';
  g.textBaseline = 'middle';
  g.fillText(text, 4, 25);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  return { tex, aspect: w / 48 };
}

interface Edge {
  curve: THREE.QuadraticBezierCurve3;
  line: THREE.Line;
  node: THREE.Object3D;
  label: string;
  busy: boolean;
}

interface Packet {
  sprite: THREE.Sprite;
  edge: Edge;
  t: number;
  speed: number;
  state: 'go' | 'back' | 'done';
  failAt: number; // < 0 never fails
  retried: boolean;
  op: string;
  amount: number;
  wait: number;
}

interface Burst {
  sprite: THREE.Sprite;
  life: number;
  max: number;
  grow: number;
}

const SEG = 72;

export function createScene(canvas: HTMLCanvasElement, opts: SceneOptions): SceneApi {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, 0, 10.5);

  const root = new THREE.Group();
  const spin = new THREE.Group();
  root.add(spin);
  scene.add(root);

  const glow = glowTexture();
  const ring = ringTexture();
  const coarse = matchMedia('(pointer: coarse)').matches || window.innerWidth < 760;

  // --- core
  const coreGeo = new THREE.IcosahedronGeometry(1.05, 1);
  const coreWire = new THREE.LineSegments(
    new THREE.WireframeGeometry(coreGeo),
    new THREE.LineBasicMaterial({ color: PAPER, transparent: true, opacity: 0.22 }),
  );
  spin.add(coreWire);
  const coreOuter = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.6, 0)),
    new THREE.LineBasicMaterial({ color: PAPER, transparent: true, opacity: 0.07 }),
  );
  spin.add(coreOuter);
  const heart = new THREE.Mesh(new THREE.SphereGeometry(0.19, 32, 32), new THREE.MeshBasicMaterial({ color: ACCENT }));
  root.add(heart);
  const heartGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: ACCENT, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  heartGlow.scale.setScalar(2.2);
  const heartCore = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: new THREE.Color('#ffd9c7'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  heartCore.scale.setScalar(0.5);
  root.add(heartCore);
  root.add(heartGlow);

  // --- nodes + edges
  const count = coarse ? 8 : 11;
  const edges: Edge[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - ((i + 0.5) / count) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = golden * i;
    const R = 3.4 + (i % 3) * 0.45;
    const pos = new THREE.Vector3(Math.cos(th) * r * R, y * R * 0.62, Math.sin(th) * r * R);

    const node = new THREE.Group();
    node.position.copy(pos);
    const dot = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), new THREE.MeshBasicMaterial({ color: PAPER }));
    node.add(dot);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: PAPER, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.scale.setScalar(0.55);
    node.add(halo);
    const name = DEVICES[i % DEVICES.length];
    const { tex, aspect } = labelTexture(name);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.55, depthWrite: false }));
    label.name = 'label';
    const lh = 0.12;
    label.scale.set(lh * aspect, lh, 1);
    label.center.set(-0.12, 0.5);
    node.add(label);
    spin.add(node);

    const mid = pos.clone().multiplyScalar(0.5);
    const bend = new THREE.Vector3().crossVectors(pos, new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(0.9 + (i % 2) * 0.6);
    mid.add(bend).add(new THREE.Vector3(0, ((i % 3) - 1) * 0.5, 0));
    const curve = new THREE.QuadraticBezierCurve3(pos.clone(), mid, new THREE.Vector3(0, 0, 0));
    const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(SEG));
    geo.setDrawRange(0, 0);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: PAPER, transparent: true, opacity: 0.2 }));
    spin.add(line);
    edges.push({ curve, line, node, label: name, busy: false });
  }

  // --- dust
  const dustN = coarse ? 160 : 420;
  const dustPos = new Float32Array(dustN * 3);
  for (let i = 0; i < dustN; i++) {
    const r = 6 + Math.random() * 14;
    const a = Math.random() * Math.PI * 2;
    const b = Math.acos(Math.random() * 2 - 1);
    dustPos[i * 3] = Math.sin(b) * Math.cos(a) * r;
    dustPos[i * 3 + 1] = Math.cos(b) * r * 0.6;
    dustPos[i * 3 + 2] = Math.sin(b) * Math.sin(a) * r - 4;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: PAPER, map: glow, size: 0.07, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(dust);

  // --- packets
  const packets: Packet[] = [];
  const bursts: Burst[] = [];
  let opSeq = 0x3a10;
  const amounts = [5000, 12500, 20000, 35000, 48000, 75000, 150000, 250000, 410000];

  function makeSprite(color: THREE.Color, size: number, tex = glow): THREE.Sprite {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.scale.setScalar(size);
    return s;
  }

  function spawn(edge: Edge, retry?: Packet) {
    edge.busy = true;
    const p: Packet = retry ?? {
      sprite: makeSprite(ACCENT, 0.34),
      edge,
      t: 0,
      speed: 0.32 + Math.random() * 0.18,
      state: 'go',
      failAt: Math.random() < 0.28 ? 0.35 + Math.random() * 0.3 : -1,
      retried: false,
      op: 'op_' + (opSeq++).toString(16),
      amount: amounts[Math.floor(Math.random() * amounts.length)],
      wait: 0,
    };
    if (retry) {
      p.t = 0;
      p.state = 'go';
      p.failAt = -1;
      p.retried = true;
      p.sprite.material.color.copy(ACCENT);
      p.sprite.material.opacity = 1;
    } else {
      spin.add(p.sprite);
      packets.push(p);
    }
    p.sprite.position.copy(edge.curve.getPoint(0));
  }

  function burst(at: THREE.Vector3, color: THREE.Color, size: number, grow: number, parent: THREE.Object3D, tex = ring) {
    const s = makeSprite(color, size, tex);
    s.position.copy(at);
    parent.add(s);
    bursts.push({ sprite: s, life: 0, max: 0.9, grow });
  }

  let pulse = 0;
  let introT = -1; // <0 not started
  const INTRO = 2.4;
  let spawnClock = 0;
  let progress = 0;
  let active = true;
  let running = false;
  const mouse = new THREE.Vector2();
  const look = new THREE.Vector2();
  let layoutX = 0;
  let layoutY = 0;
  let baseZ = 10.5;

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, coarse ? 1.5 : 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const a = camera.aspect;
    if (a > 1.25) {
      layoutX = 3.3;
      layoutY = 0.3;
      baseZ = 10.5;
    } else if (a > 0.9) {
      layoutX = 2.8;
      layoutY = 2.2;
      baseZ = 13;
    } else {
      layoutX = 0.6;
      layoutY = 3.6;
      baseZ = 16;
    }
    camera.updateProjectionMatrix();
  }
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  window.addEventListener('pointermove', (e) => {
    mouse.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
  }, { passive: true });

  const clock = new THREE.Clock();
  const tmp = new THREE.Vector3();
  const worldTmp = new THREE.Vector3();

  function step(dt: number, time: number) {
    // intro: draw edges in
    if (introT >= 0 && introT < INTRO + 1) {
      introT += dt;
      edges.forEach((e, i) => {
        const local = THREE.MathUtils.clamp((introT - i * 0.09) / 1.1, 0, 1);
        const eased = 1 - Math.pow(1 - local, 3);
        e.line.geometry.setDrawRange(0, Math.floor(eased * (SEG + 1)));
        e.node.scale.setScalar(Math.max(0.001, eased));
      });
      const c = THREE.MathUtils.clamp(introT / 1.4, 0, 1);
      const ce = 1 - Math.pow(1 - c, 4);
      coreWire.scale.setScalar(0.4 + ce * 0.6);
      (coreWire.material as THREE.LineBasicMaterial).opacity = 0.22 * ce;
      heart.scale.setScalar(Math.max(0.001, ce));
    }

    const live = introT > 1.4 && !opts.reduced;
    if (live) {
      spawnClock -= dt;
      if (spawnClock <= 0) {
        spawnClock = 0.55 + Math.random() * 0.6;
        const free = edges.filter((e) => !e.busy);
        if (free.length) spawn(free[Math.floor(Math.random() * free.length)]);
      }
    }

    for (let i = packets.length - 1; i >= 0; i--) {
      const p = packets[i];
      if (p.wait > 0) {
        p.wait -= dt;
        if (p.wait <= 0) spawn(p.edge, p);
        continue;
      }
      if (p.state === 'go') {
        p.t += dt * p.speed;
        if (p.failAt > 0 && p.t >= p.failAt) {
          p.state = 'back';
          p.sprite.material.color.copy(MUTED);
          burst(p.sprite.position, MUTED, 0.12, 0.45, spin);
          opts.onFail(p.edge.label, p.op);
        } else if (p.t >= 1) {
          p.t = 1;
          p.state = 'done';
          pulse = 1;
          burst(new THREE.Vector3(), p.retried ? OK : ACCENT, 0.7, 1.5, root);
          opts.onSettle({ amount: p.amount, from: p.edge.label, op: p.op, retried: p.retried });
        }
      } else if (p.state === 'back') {
        p.t -= dt * 0.9;
        p.sprite.material.opacity = 0.5 + 0.5 * Math.sin(time * 30);
        if (p.t <= 0) {
          p.t = 0;
          p.wait = 0.5;
          p.sprite.material.opacity = 0;
        }
      }
      if (p.state === 'done') {
        spin.remove(p.sprite);
        p.sprite.material.dispose();
        p.edge.busy = false;
        packets.splice(i, 1);
        continue;
      }
      p.edge.curve.getPoint(THREE.MathUtils.clamp(p.t, 0, 1), tmp);
      p.sprite.position.copy(tmp);
    }

    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i];
      b.life += dt;
      const k = b.life / b.max;
      b.sprite.scale.setScalar(b.sprite.scale.x + dt * b.grow);
      b.sprite.material.opacity = Math.max(0, 1 - k) * 0.6;
      if (k >= 1) {
        b.sprite.parent?.remove(b.sprite);
        b.sprite.material.dispose();
        bursts.splice(i, 1);
      }
    }

    pulse = Math.max(0, pulse - dt * 2.2);
    const hs = (introT > 1.4 ? 1 : heart.scale.x) * (1 + pulse * 0.45);
    heart.scale.setScalar(hs);
    heartGlow.material.opacity = 0.45 + pulse * 0.5 + Math.sin(time * 1.6) * 0.05;
    heartGlow.scale.setScalar(2.0 + pulse * 1.2);
    heartCore.scale.setScalar(0.5 + pulse * 0.25);
    // labels fade with depth: nodes on the far side recede
    edges.forEach((e) => {
      e.node.getWorldPosition(tmp);
      const depth = THREE.MathUtils.clamp((tmp.z + 4) / 8, 0, 1);
      const lbl = e.node.getObjectByName('label') as THREE.Sprite;
      lbl.material.opacity = 0.12 + depth * 0.5;
    });

    // motion
    const speed = opts.reduced ? 0 : 1;
    spin.rotation.y += dt * 0.06 * speed;
    coreWire.rotation.x += dt * 0.1 * speed;
    coreWire.rotation.y -= dt * 0.14 * speed;
    coreOuter.rotation.y += dt * 0.04 * speed;
    dust.rotation.y += dt * 0.01 * speed;

    look.lerp(mouse, 0.04);
    root.rotation.x = look.y * 0.12 + progress * 0.5;
    root.rotation.y = look.x * 0.22;
    root.position.set(layoutX, layoutY + progress * 2.2, 0);
    camera.position.z = baseZ + progress * 6;
    camera.position.x = look.x * 0.25;
    camera.position.y = -look.y * 0.18;
    worldTmp.set(layoutX * 0.6, camera.aspect > 1.25 ? layoutY * 0.4 : 0, 0);
    camera.lookAt(worldTmp);

    renderer.render(scene, camera);
  }

  function loop() {
    if (!active) {
      running = false;
      return;
    }
    running = true;
    const dt = Math.min(clock.getDelta(), 1 / 20);
    step(dt, clock.elapsedTime);
    requestAnimationFrame(loop);
  }

  document.addEventListener('visibilitychange', () => {
    api.setActive(!document.hidden && heroVisible);
  });
  let heroVisible = true;

  const api: SceneApi = {
    setProgress(p) {
      progress = p;
    },
    setActive(on) {
      heroVisible = on;
      const want = on && !document.hidden;
      if (want === active && running === want) return;
      active = want;
      if (want && !running) {
        clock.getDelta();
        requestAnimationFrame(loop);
      }
    },
    intro() {
      introT = opts.reduced ? INTRO + 1 : 0;
      if (opts.reduced) {
        edges.forEach((e) => {
          e.line.geometry.setDrawRange(0, SEG + 1);
          e.node.scale.setScalar(1);
        });
        coreWire.scale.setScalar(1);
        heart.scale.setScalar(1);
        (coreWire.material as THREE.LineBasicMaterial).opacity = 0.22;
      }
    },
  };

  edges.forEach((e) => e.node.scale.setScalar(0.001));
  heart.scale.setScalar(0.001);
  (coreWire.material as THREE.LineBasicMaterial).opacity = 0;
  requestAnimationFrame(loop);
  return api;
}
