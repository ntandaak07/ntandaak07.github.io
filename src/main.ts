import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource-variable/inter-tight';
import '@fontsource-variable/jetbrains-mono';
import 'lenis/dist/lenis.css';
import './style.css';

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import type { SceneApi, SettleEvent } from './scene';
import { initSnap } from './snap';

gsap.registerPlugin(ScrollTrigger);

const root = document.documentElement;
const reduced = root.classList.contains('reduced');
root.classList.add('js');
const $ = <T extends Element = HTMLElement>(s: string, el: ParentNode = document) => el.querySelector(s) as T;
const $$ = <T extends Element = HTMLElement>(s: string, el: ParentNode = document) => Array.from(el.querySelectorAll(s)) as T[];

/* ---------------- smooth scroll ---------------- */
let lenis: Lenis | null = null;
if (!reduced) {
  lenis = new Lenis({ duration: 1.15, easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)) });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis!.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}

function scrollToHash(hash: string) {
  const target = hash === '#top' ? 0 : (document.querySelector(hash) as HTMLElement | null);
  if (target === null) return;
  if (lenis) lenis.scrollTo(target, { offset: 0, duration: 1.4 });
  else if (target === 0) window.scrollTo({ top: 0 });
  else target.scrollIntoView();
  if (target !== 0) {
    target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  }
}
$$<HTMLAnchorElement>('a[href^="#"]').forEach((a) => {
  a.addEventListener('click', (e) => {
    const h = a.getAttribute('href')!;
    if (h.length < 2) return;
    e.preventDefault();
    scrollToHash(h);
    history.replaceState(null, '', h === '#top' ? location.pathname : h);
  });
});

/* ---------------- clock ---------------- */
const clockEl = $('#clock');
const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Kampala', hour: '2-digit', minute: '2-digit', hour12: false });
const tick = () => (clockEl.textContent = fmt.format(new Date()) + ' EAT');
tick();
setInterval(tick, 15_000);

/* ---------------- nav ---------------- */
const nav = $('#nav');
let lastY = 0;
function onScroll(y: number) {
  nav.classList.toggle('is-solid', y > 40);
  const down = y > lastY && y > window.innerHeight * 0.6;
  if (Math.abs(y - lastY) > 4) nav.classList.toggle('is-hidden', down);
  lastY = y;
}
if (lenis) lenis.on('scroll', ({ scroll }: { scroll: number }) => onScroll(scroll));
else window.addEventListener('scroll', () => onScroll(window.scrollY), { passive: true });
nav.addEventListener('focusin', () => nav.classList.remove('is-hidden'));

const navLinks = $$<HTMLAnchorElement>('[data-nav]');
navLinks.forEach((a) => {
  const sec = $(a.getAttribute('href')!);
  ScrollTrigger.create({
    trigger: sec,
    start: 'top 50%',
    end: 'bottom 50%',
    onToggle: (self) => {
      a.classList.toggle('is-active', self.isActive);
      if (self.isActive) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    },
  });
});

/* ---------------- scene events (no on-screen journal) ---------------- */
function onSettle(_e: SettleEvent) {}
function onFail(_from: string, _op: string) {}

/* ---------------- 3D scene ---------------- */
const canvas = $<HTMLCanvasElement>('#scene');
let scene: SceneApi | null = null;
function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}
async function startScene() {
  if (!hasWebGL()) return;
  const { createScene } = await import('./scene');
  scene = createScene(canvas, { reduced, onSettle, onFail });
  scene.intro();
  gsap.to(canvas, { opacity: 1, duration: 1.6, ease: 'power2.out' });
  ScrollTrigger.create({
    trigger: '#hero',
    start: 'top top',
    end: 'bottom top',
    onUpdate: (self) => {
      scene!.setProgress(self.progress);
      canvas.style.opacity = String(1 - self.progress * 0.85);
    },
    onToggle: (self) => scene!.setActive(self.isActive),
  });
}

/* ---------------- intro ---------------- */
function typeKicker(tl: gsap.core.Timeline, at: number) {
  const el = $('#kicker');
  const text = el.dataset.text ?? '';
  const o = { n: 0 };
  el.textContent = '';
  tl.to(o, {
    n: text.length,
    duration: text.length * 0.032,
    ease: 'none',
    onUpdate: () => (el.textContent = text.slice(0, Math.round(o.n))),
  }, at);
}

async function intro() {
  await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1200))]);
  root.classList.remove('is-loading');
  startScene();
  if (reduced) return;
  const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
  tl.from('.hero__title .line > span', { yPercent: 105, duration: 1.6, stagger: 0.12 }, 0.15);
  typeKicker(tl, 0.1);
  tl.from('[data-intro]', { opacity: 0, y: 18, duration: 1.2, stagger: 0.1 }, 0.75);
  tl.from('.nav', { opacity: 0, y: -12, duration: 1 }, 0.5);
}
intro();

/* ---------------- section reveals ---------------- */
if (!reduced) {
  $$('.section__title, .contact__title, .balance__q').forEach((h) => {
    gsap.from(h.querySelectorAll('.line > span'), {
      yPercent: 105,
      duration: 1.3,
      ease: 'expo.out',
      stagger: 0.1,
      scrollTrigger: { trigger: h, start: 'top 85%', toggleActions: 'play none none none', once: true },
      immediateRender: h.getBoundingClientRect().top > window.innerHeight * 0.85,
    });
  });
  const reveal = (els: Element[]) => gsap.to(els, { opacity: 1, y: 0, duration: 1.1, ease: 'expo.out', stagger: 0.08, overwrite: true });
  ScrollTrigger.batch('[data-reveal]', { start: 'top 90%', onEnter: reveal, onEnterBack: reveal, onLeave: reveal });
  // anything already above the screen (reload part-way down, or a fast jump) is shown at once
  const showPassed = () => {
    $$('[data-reveal]').forEach((el) => {
      if (el.getBoundingClientRect().top < window.innerHeight * 0.9 && getComputedStyle(el).opacity === '0') gsap.set(el, { opacity: 1, y: 0 });
    });
  };
  ScrollTrigger.addEventListener('refresh', showPassed);
  window.addEventListener('load', showPassed);
  setTimeout(showPassed, 600);
  // portrait: clip reveal + parallax
  const frame = $('.exp__frame');
  gsap.fromTo(frame, { clipPath: 'inset(100% 0 0 0)' }, {
    clipPath: 'inset(0% 0 0 0)', duration: 1.6, ease: 'expo.out',
    scrollTrigger: { trigger: frame, start: 'top 85%' },
  });
  gsap.fromTo('.exp__frame img', { yPercent: -8 }, {
    yPercent: 0, ease: 'none',
    scrollTrigger: { trigger: '#experience', start: 'top bottom', end: 'bottom top', scrub: true },
  });
  // rules: number drifts against scroll
  if (matchMedia('(min-width: 821px)').matches) $$('.rule__n').forEach((n) => {
    gsap.fromTo(n, { y: 40 }, { y: -20, ease: 'none', scrollTrigger: { trigger: n, start: 'top bottom', end: 'bottom top', scrub: true } });
  });
} else {
  $$('[data-reveal]').forEach((el) => ((el as HTMLElement).style.opacity = '1'));
}


/* ---------------- diagrams ---------------- */
if (!reduced) {
  $$<SVGSVGElement>('.dg').forEach((svg) => {
    const wires = Array.from(svg.querySelectorAll<SVGPathElement>('.wire:not(.dash)'));
    wires.forEach((w) => {
      const L = w.getTotalLength();
      gsap.set(w, { strokeDasharray: L, strokeDashoffset: L });
    });
    const tl = gsap.timeline({ scrollTrigger: { trigger: svg, start: 'top 78%' } });
    tl.from(svg.querySelectorAll('.box, .label'), { opacity: 0, y: 10, duration: 0.7, stagger: 0.07, ease: 'expo.out' })
      .to(wires, { strokeDashoffset: 0, duration: 0.8, stagger: 0.07, ease: 'power2.inOut' }, 0.25)
      .from(svg.querySelectorAll('.dash, .note, .rule-line'), { opacity: 0, duration: 0.6, stagger: 0.04 }, '>-0.3');
  });
}

initSnap(reduced);

// CR7: "working hard" leaps like his header jump, then lands
if (!reduced) {
  gsap.timeline({ scrollTrigger: { trigger: '#cr7', start: 'top 70%', toggleActions: 'play none none reverse' } })
    .from('.cr7__q', { opacity: 0, y: 30, duration: 0.6, ease: 'power3.out' })
    .to('.cr7__jump', { y: '-0.45em', scaleY: 1.06, duration: 0.32, ease: 'power2.out' }, 0.5)
    .to('.cr7__jump', { y: 0, scaleY: 1, duration: 0.7, ease: 'bounce.out' });
}

/* ---------------- race quote: lies sprint past, the truth arrives slowly and stays ---------------- */
if (!reduced) {
  const tl = gsap.timeline({ scrollTrigger: { trigger: '#race', start: 'top 70%', toggleActions: 'play none none reverse' } });
  tl.fromTo('.race__lie', { x: '60vw', opacity: 0, skewX: -18 }, { x: '0vw', opacity: 1, skewX: 0, duration: 0.18, ease: 'power4.out' }, 0)
    .to('.race__lie', { opacity: 0.6, duration: 0.2 }, 0.35)
    .fromTo('.race__truth', { x: '10vw', opacity: 0 }, { x: '0vw', opacity: 1, duration: 0.8, ease: 'none' }, 0.1)
    .fromTo('.race__fill', { scaleX: 0 }, { scaleX: 1, duration: 0.9, ease: 'none' }, 0.1);
} else {
  gsap.set('.race__fill', { scaleX: 1 });
}

/* ---------------- case studies ---------------- */
const rows = $$<HTMLButtonElement>('.case__row');
function setOpen(btn: HTMLButtonElement, open: boolean) {
  const panel = document.getElementById(btn.getAttribute('aria-controls')!)!;
  btn.setAttribute('aria-expanded', String(open));
  gsap.killTweensOf(panel);
  if (open) {
    panel.hidden = false;
    if (reduced) return;
    gsap.fromTo(panel, { height: 0 }, {
      height: 'auto', duration: 0.9, ease: 'expo.out',
      onUpdate: () => ScrollTrigger.update(),
      onComplete: () => { panel.style.height = ''; lenis?.resize(); ScrollTrigger.refresh(); },
    });
    gsap.fromTo(panel.querySelectorAll('.case__text > *, .case__visual > *'), { opacity: 0, y: 24 }, {
      opacity: 1, y: 0, duration: 0.9, ease: 'expo.out', stagger: 0.04, delay: 0.1,
    });
  } else {
    if (reduced) { panel.hidden = true; return; }
    gsap.to(panel, {
      height: 0, duration: 0.6, ease: 'expo.inOut',
      onComplete: () => { panel.hidden = true; panel.style.height = ''; lenis?.resize(); ScrollTrigger.refresh(); },
    });
  }
}
rows.forEach((btn) => {
  btn.addEventListener('click', () => {
    const open = btn.getAttribute('aria-expanded') !== 'true';
    rows.forEach((b) => b !== btn && b.getAttribute('aria-expanded') === 'true' && setOpen(b, false));
    setOpen(btn, open);
    hidePreview();
    if (open && lenis) {
      const li = btn.closest('.case') as HTMLElement;
      setTimeout(() => lenis!.scrollTo(li, { offset: -80, duration: 1.1 }), 380);
    }
  });
});

/* ---------------- hover preview ---------------- */
const preview = $('#preview');
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
let previewOn = false;
const qx = gsap.quickTo(preview, 'x', { duration: 0.6, ease: 'power3' });
const qy = gsap.quickTo(preview, 'y', { duration: 0.6, ease: 'power3' });
const qr = gsap.quickTo(preview, 'rotation', { duration: 0.8, ease: 'power3' });
let lastPX = 0;
function hidePreview() {
  if (!previewOn) return;
  previewOn = false;
  gsap.to(preview, { autoAlpha: 0, scale: 0.92, duration: 0.3, ease: 'power2.out', overwrite: 'auto' });
}
if (finePointer && !reduced) {
  gsap.set(preview, { xPercent: -50, yPercent: -50, scale: 0.92 });
  window.addEventListener('pointermove', (e) => {
    qx(e.clientX + 170);
    qy(e.clientY);
    qr(THREE_clamp((e.clientX - lastPX) * 0.3, -4, 4));
    lastPX = e.clientX;
  }, { passive: true });
  rows.forEach((btn) => {
    btn.addEventListener('pointerenter', () => {
      if (btn.getAttribute('aria-expanded') === 'true') return;
      const id = btn.dataset.preview!;
      $$('.pv', preview).forEach((p) => p.classList.toggle('is-on', p.id === id));
      preview.style.width = id === 'p-duka' ? '380px' : '280px';
      preview.style.height = id === 'p-duka' ? '216px' : id === 'p-field' || id === 'p-pesa' ? '300px' : '190px';
      previewOn = true;
      gsap.to(preview, { autoAlpha: 1, scale: 1, duration: 0.45, ease: 'expo.out', overwrite: 'auto' });
    });
    btn.addEventListener('pointerleave', hidePreview);
  });
  window.addEventListener('scroll', hidePreview, { passive: true });
  lenis?.on('scroll', () => previewOn && hidePreview());
}
function THREE_clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, v));
}

/* ---------------- stage spotlight ---------------- */
const stage = document.querySelector<HTMLElement>('.testimonial');
if (stage && finePointer && !reduced) {
  const pos = { x: 50, y: 40 };
  const paint = () => { stage.style.setProperty('--mx', pos.x + '%'); stage.style.setProperty('--my', pos.y + '%'); };
  stage.addEventListener('pointermove', (e) => {
    const r = stage.getBoundingClientRect();
    gsap.to(pos, { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100, duration: 0.5, ease: 'power3', overwrite: true, onUpdate: paint });
  });
}

/* ---------------- copy email ---------------- */
const copyBtn = $<HTMLButtonElement>('#copy');
const copyLabel = $('#copy-label');
const live = $('#live');
copyBtn.addEventListener('click', async () => {
  const email = copyBtn.dataset.email!;
  try {
    await navigator.clipboard.writeText(email);
    copyLabel.textContent = 'Copied ✓';
    live.textContent = 'Email address copied';
  } catch {
    copyLabel.textContent = email;
  }
  copyBtn.classList.add('is-done');
  setTimeout(() => {
    copyLabel.textContent = 'Copy email';
    copyBtn.classList.remove('is-done');
  }, 2200);
});

window.addEventListener('load', () => ScrollTrigger.refresh());
