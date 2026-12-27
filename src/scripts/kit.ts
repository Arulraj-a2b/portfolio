/**
 * Motion kit.
 *
 * Everything here is an enhancement. The page is complete and readable without this file,
 * and nothing runs when the visitor asks for reduced motion.
 *
 *   [data-pointer]           gets --mx and --my (-1..1, eased) relative to its own centre. Fine pointers only.
 *   [data-scene]             gets --p   (0 as its top enters the bottom of the viewport, 1 as its bottom leaves the top)
 *                            and  --pin (0..1 across the pinned distance of a section taller than the viewport).
 *   [data-count]             counts up to the number in its text the first time it scrolls into view.
 *   [data-depth="map.webp"]  a wrapper around one <img>: the image is redrawn on a WebGL canvas with depth parallax
 *                            that follows the pointer (or sways gently on touch screens). Optional
 *                            data-depth-strength="0.035". Starts after the page has painted; skipped on data saver.
 *
 *   html.kit-on       is set while the kit is running
 *   html.kit-reduced  is set when reduced motion is requested (nothing else runs)
 *
 * In CSS, always read the variables with a fallback that is the finished state:
 * var(--mx, 0), var(--p, 0.5), var(--pin, 1).
 */

const win = window;
const doc = document;
const root = doc.documentElement;

const reduce = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = win.matchMedia('(pointer: fine)').matches;
const saveData = Boolean(
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData,
);

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const clamp11 = (v: number): number => (v < -1 ? -1 : v > 1 ? 1 : v);
const all = (selector: string): HTMLElement[] => Array.from(doc.querySelectorAll<HTMLElement>(selector));

const pointer = { x: 0, y: 0, has: false };
const pointerSubscribers: Array<() => void> = [];

/* ------------------------------------------------------------------ pointer */

function initPointer(): void {
  const items = all('[data-pointer]').map((el) => ({ el, x: 0, y: 0 }));
  let raf = 0;

  const frame = (): void => {
    let moving = false;
    const halfW = win.innerWidth / 2;
    const halfH = win.innerHeight / 2;
    for (const item of items) {
      let targetX = 0;
      let targetY = 0;
      if (pointer.has) {
        const r = item.el.getBoundingClientRect();
        targetX = clamp11((pointer.x - (r.left + r.width / 2)) / halfW);
        targetY = clamp11((pointer.y - (r.top + r.height / 2)) / halfH);
      }
      item.x += (targetX - item.x) * 0.09;
      item.y += (targetY - item.y) * 0.09;
      if (Math.abs(targetX - item.x) > 0.0015 || Math.abs(targetY - item.y) > 0.0015) moving = true;
      item.el.style.setProperty('--mx', item.x.toFixed(4));
      item.el.style.setProperty('--my', item.y.toFixed(4));
    }
    raf = moving ? win.requestAnimationFrame(frame) : 0;
  };
  const kick = (): void => {
    if (!raf && items.length) raf = win.requestAnimationFrame(frame);
  };
  const notify = (): void => {
    kick();
    for (const subscriber of pointerSubscribers) subscriber();
  };

  if (!fine) return;
  win.addEventListener(
    'pointermove',
    (event) => {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.has = true;
      notify();
    },
    { passive: true },
  );
  root.addEventListener('pointerleave', () => {
    pointer.has = false;
    notify();
  });
}

/* ------------------------------------------------------------ scroll scenes */

function initScenes(): void {
  const scenes = all('[data-scene]').map((el) => ({ el, p: -1, pin: -1 }));
  if (!scenes.length) return;
  let raf = 0;

  const frame = (): void => {
    raf = 0;
    const vh = win.innerHeight;
    for (const scene of scenes) {
      const r = scene.el.getBoundingClientRect();
      const p = clamp01((vh - r.top) / (r.height + vh));
      const pin = r.height > vh + 1 ? clamp01(-r.top / (r.height - vh)) : p;
      if (Math.abs(p - scene.p) > 0.0005) {
        scene.p = p;
        scene.el.style.setProperty('--p', p.toFixed(4));
      }
      if (Math.abs(pin - scene.pin) > 0.0005) {
        scene.pin = pin;
        scene.el.style.setProperty('--pin', pin.toFixed(4));
      }
    }
  };
  const kick = (): void => {
    if (!raf) raf = win.requestAnimationFrame(frame);
  };
  win.addEventListener('scroll', kick, { passive: true });
  win.addEventListener('resize', kick);
  win.addEventListener('load', kick);
  kick();
}

/* ----------------------------------------------------------------- count-up */

function initCounts(): void {
  const targets = all('[data-count]');
  if (!targets.length || !('IntersectionObserver' in win)) return;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        const el = entry.target as HTMLElement;
        const match = /^(\D*)(\d+)(.*)$/.exec((el.textContent ?? '').trim());
        if (!match) continue;
        const prefix = match[1] ?? '';
        const end = Number.parseInt(match[2] ?? '0', 10);
        const suffix = match[3] ?? '';
        const start = win.performance.now();
        const step = (now: number): void => {
          const k = Math.min(1, Math.max(0, (now - start) / 1300));
          const eased = 1 - Math.pow(1 - k, 3);
          el.textContent = prefix + Math.round(end * eased) + suffix;
          if (k < 1) win.requestAnimationFrame(step);
        };
        step(start);
      }
    },
    { threshold: 0.6 },
  );
  for (const el of targets) observer.observe(el);
}

/* ------------------------------------------------------------- depth avatar */

const VERTEX = 'attribute vec2 a;varying vec2 v;void main(){v=a*0.5+0.5;gl_Position=vec4(a,0.0,1.0);}';
const FRAGMENT =
  'precision mediump float;uniform sampler2D i;uniform sampler2D d;uniform vec2 o;uniform vec2 s;varying vec2 v;' +
  'void main(){vec2 u=(v-0.5)*s+0.5;' +
  'if(u.x<0.0||u.x>1.0||u.y<0.0||u.y>1.0){gl_FragColor=vec4(0.0);return;}' +
  'float z=texture2D(d,u).r;vec2 q=clamp(u+o*(z-0.5),0.0,1.0);gl_FragColor=texture2D(i,q);}';

function depthAvatar(wrap: HTMLElement): void {
  const img = wrap.querySelector('img');
  const mapUrl = wrap.dataset.depth;
  if (!img || !mapUrl || wrap.dataset.depthReady) return;
  wrap.dataset.depthReady = 'pending';
  const strength = Number.parseFloat(wrap.dataset.depthStrength ?? '') || 0.035;

  const canvas = doc.createElement('canvas');
  let context: WebGLRenderingContext | null = null;
  try {
    context = canvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      powerPreference: 'low-power',
    });
  } catch {
    context = null;
  }
  if (!context) return;
  const gl = context;

  const map = new Image();
  map.decoding = 'async';
  map.onload = () => {
    if (img.complete && img.naturalWidth) start();
    else img.addEventListener('load', start, { once: true });
  };
  map.src = mapUrl;

  function compile(type: number, source: string): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
  }
  function upload(unit: number, source: TexImageSource): void {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  }

  function start(): void {
    if (!img) return;
    const image = img;
    const vertex = compile(gl.VERTEX_SHADER, VERTEX);
    const fragment = compile(gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram();
    if (!vertex || !fragment || !program) return;
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'a');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    try {
      upload(0, image);
      upload(1, map);
    } catch {
      return;
    }
    gl.uniform1i(gl.getUniformLocation(program, 'i'), 0);
    gl.uniform1i(gl.getUniformLocation(program, 'd'), 1);
    const uOffset = gl.getUniformLocation(program, 'o');
    const uScale = gl.getUniformLocation(program, 's');
    gl.clearColor(0, 0, 0, 0);

    if (win.getComputedStyle(wrap).position === 'static') wrap.style.position = 'relative';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:absolute;pointer-events:none;display:block;max-width:none;';
    wrap.appendChild(canvas);

    let offsetX = 0;
    let offsetY = 0;
    let scaleX = 1;
    let scaleY = 1;
    let raf = 0;
    let visible = true;
    let shown = false;
    let dead = false;

    const kick = (): void => {
      if (!raf && !dead) raf = win.requestAnimationFrame(frame);
    };

    const layout = (): void => {
      const width = image.offsetWidth;
      const height = image.offsetHeight;
      if (!width || !height) return;
      canvas.style.left = `${image.offsetLeft}px`;
      canvas.style.top = `${image.offsetTop}px`;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      const style = win.getComputedStyle(image);
      canvas.style.borderRadius = style.borderRadius;
      const ratio = Math.min(2, win.devicePixelRatio || 1);
      const pixelWidth = Math.min(1024, Math.round(width * ratio));
      const pixelHeight = Math.round((pixelWidth * height) / width);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      const imageAspect = image.naturalWidth / image.naturalHeight;
      const boxAspect = width / height;
      scaleX = 1;
      scaleY = 1;
      if (style.objectFit === 'cover') {
        if (boxAspect > imageAspect) scaleY = imageAspect / boxAspect;
        else scaleX = boxAspect / imageAspect;
      } else if (style.objectFit === 'contain' || style.objectFit === 'scale-down') {
        if (boxAspect > imageAspect) scaleX = boxAspect / imageAspect;
        else scaleY = imageAspect / boxAspect;
      }
      kick();
    };

    function frame(now: number): void {
      raf = 0;
      if (dead || !visible || doc.hidden) return;
      let targetX: number;
      let targetY: number;
      const follow = fine && pointer.has;
      if (follow) {
        const r = canvas.getBoundingClientRect();
        targetX = clamp11((pointer.x - (r.left + r.width / 2)) / (win.innerWidth / 2));
        targetY = clamp11((pointer.y - (r.top + r.height / 2)) / (win.innerHeight / 2));
      } else {
        targetX = Math.sin(now * 0.0007) * 0.55;
        targetY = Math.cos(now * 0.0005) * 0.35;
      }
      offsetX += (targetX - offsetX) * 0.07;
      offsetY += (targetY - offsetY) * 0.07;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uOffset, -offsetX * strength, offsetY * strength);
      gl.uniform2f(uScale, scaleX, scaleY);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (!shown) {
        shown = true;
        image.style.opacity = '0';
        wrap.dataset.depthReady = 'on';
      }
      const settled = follow && Math.abs(targetX - offsetX) < 0.002 && Math.abs(targetY - offsetY) < 0.002;
      if (!settled) kick();
    }

    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      dead = true;
      image.style.opacity = '';
      wrap.dataset.depthReady = 'lost';
      canvas.remove();
    });
    pointerSubscribers.push(kick);
    doc.addEventListener('visibilitychange', kick);
    if ('IntersectionObserver' in win) {
      new IntersectionObserver((entries) => {
        visible = entries[entries.length - 1]?.isIntersecting ?? true;
        kick();
      }).observe(wrap);
    }
    if ('ResizeObserver' in win) new ResizeObserver(layout).observe(image);
    win.addEventListener('resize', layout);
    layout();
  }
}

function initDepth(): void {
  if (saveData) return;
  const run = (): void => {
    for (const wrap of all('[data-depth]')) depthAvatar(wrap);
  };
  const whenIdle = (): void => {
    if ('requestIdleCallback' in win) win.requestIdleCallback(run, { timeout: 1500 });
    else setTimeout(run, 300);
  };
  if (doc.readyState === 'complete') whenIdle();
  else win.addEventListener('load', whenIdle, { once: true });
}

/* --------------------------------------------------------------------- boot */

if (reduce) {
  root.classList.add('kit-reduced');
} else {
  root.classList.add('kit-on');
  initPointer();
  initScenes();
  initCounts();
  initDepth();
}

export {};
