import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

/** Turns the repeated word into dust, Thanos-snap style, leaving the quote balanced. */
export function initSnap(reduced: boolean) {
  const dup = document.getElementById('snap-dup');
  const fig = dup?.closest('figure') as HTMLElement | null;
  const canvas = document.getElementById('snap-dust') as HTMLCanvasElement | null;
  if (!dup || !fig || !canvas) return;
  const ctx = canvas.getContext('2d')!;
  let raf = 0;
  let busy = false;
  let fullWidth = 0;

  function snap() {
    if (busy) return;
    busy = true;
    fullWidth = dup!.getBoundingClientRect().width;
    if (reduced) {
      gsap.set(dup, { width: 0, opacity: 0 });
      busy = false;
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = canvas!.clientWidth;
    const ch = canvas!.clientHeight;
    canvas!.width = cw * dpr;
    canvas!.height = ch * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cr = canvas!.getBoundingClientRect();
    const r = dup!.getBoundingClientRect();
    const cs = getComputedStyle(dup!);

    // paint the word off-screen, then sample its pixels as grains
    const off = document.createElement('canvas');
    const w = Math.ceil(r.width * dpr);
    const h = Math.ceil(r.height * dpr * 1.2);
    off.width = w;
    off.height = h;
    const o = off.getContext('2d', { willReadFrequently: true })!;
    o.scale(dpr, dpr);
    o.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    o.fillStyle = cs.color;
    o.textBaseline = 'middle';
    o.fillText((dup!.textContent ?? '').trim(), 0, r.height / 2);
    const data = o.getImageData(0, 0, w, h).data;
    const step = Math.max(2, Math.round(1.5 * dpr));
    const grains: { x: number; y: number; vx: number; vy: number; d: number; l: number; s: number; c: string }[] = [];
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const i = (y * w + x) * 4;
        if (data[i + 3] < 80) continue;
        grains.push({
          x: r.left - cr.left + x / dpr,
          y: r.top - cr.top + y / dpr,
          vx: 40 + Math.random() * 120,
          vy: -(30 + Math.random() * 90),
          d: (x / w) * 0.8 + Math.random() * 0.3,
          l: 1 + Math.random() * 1,
          s: 1 + Math.random() * 1.6,
          c: `rgb(${data[i]},${data[i + 1]},${data[i + 2]})`,
        });
      }
    }
    gsap.set(dup, { opacity: 0 });
    let t = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 1 / 20);
      last = now;
      t += dt;
      ctx.clearRect(0, 0, cw, ch);
      let alive = 0;
      for (const g of grains) {
        const age = t - g.d;
        if (age < 0) { ctx.fillStyle = g.c; ctx.fillRect(g.x, g.y, g.s, g.s); alive++; continue; }
        const k = age / g.l;
        if (k >= 1) continue;
        alive++;
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = g.c;
        ctx.fillRect(g.x + g.vx * age + Math.sin(age * 5 + g.y) * 8 * age, g.y + g.vy * age - 20 * age * age, g.s, g.s);
        ctx.globalAlpha = 1;
      }
      if (alive) raf = requestAnimationFrame(frame);
      else { ctx.clearRect(0, 0, cw, ch); busy = false; }
    };
    raf = requestAnimationFrame(frame);
    // close the gap once the dust has left
    gsap.fromTo(dup, { width: fullWidth }, { width: 0, duration: 0.9, delay: 1.1, ease: 'expo.inOut' });
  }

  // put "not" back while the quote is off-screen, so the snap plays every time you scroll to it
  let pending: gsap.core.Tween | null = null;
  function reset() {
    pending?.kill();
    cancelAnimationFrame(raf);
    ctx.clearRect(0, 0, canvas!.width, canvas!.height);
    gsap.killTweensOf(dup);
    gsap.set(dup, { clearProps: 'width,opacity' });
    busy = false;
  }
  const play = () => { pending?.kill(); pending = gsap.delayedCall(0.9, snap); };
  ScrollTrigger.create({
    trigger: fig, start: 'top 60%', end: 'bottom top',
    onEnter: play, onEnterBack: play, onLeave: reset, onLeaveBack: reset,
  });
}
