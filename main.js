/* The company name and the booking link live here and nowhere else.
   `booking` can be a calendar link, a hosted form or "mailto:name@company.com".
   Both "Book a pentest" buttons use it. */
const SITE = { name: "Trebux AI", booking: "mailto:suyashkankane@kgpian.iitkgp.ac.in?subject=Book%20a%20pentest" };

(() => {
  "use strict";

  document.querySelectorAll("[data-brand]").forEach((el) => { el.textContent = SITE.name; });
  if (SITE.booking) document.querySelectorAll("[data-book]").forEach((el) => { el.href = SITE.booking; });
  document.title = `${SITE.name}: ${document.title}`;

  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isSmall = () => innerWidth <= 820;
  /* Where the route crosses from one section to the next, as a share of width. */
  const ROUTE_X = () => (isSmall() ? 0.92 : 0.66);

  const NIGHT = { ground: "#0b1437", trace: "118,145,226", pulse: "226,233,255", red: "255,92,104", teal: "61,220,188" };
  const DAY = { ground: "#f7f9fe", dot: "44,62,128", trace: "92,112,186", red: "208,28,52", teal: "10,138,116" };

  /* ---------- Helpers ---------- */

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ramp = (v, a, b) => clamp((v - a) / (b - a));
  const ease = (v) => 1 - Math.pow(1 - v, 3);

  /* Seeded, so the drawing is the same on every visit. */
  function random(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function fit(canvas) {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineJoin = "round";
    return { ctx, w, h, dpr };
  }

  /* ---------- Paths ---------- */

  function path(pts) {
    const at = [0];
    for (let i = 1; i < pts.length; i++) {
      at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    }
    return { pts, at, len: at[at.length - 1] };
  }

  function pointAt(p, s) {
    s = clamp(s, 0, p.len);
    let i = 1;
    while (i < p.at.length - 1 && p.at[i] < s) i++;
    const k = (s - p.at[i - 1]) / (p.at[i] - p.at[i - 1] || 1);
    const [a, b] = [p.pts[i - 1], p.pts[i]];
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  }

  /* Strokes the stretch of a path between two distances along it. */
  function stroke(ctx, p, from, to, colour, width) {
    from = Math.max(0, from); to = Math.min(p.len, to);
    if (to <= from) return;
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(...pointAt(p, from));
    p.at.forEach((s, i) => { if (s > from && s < to) ctx.lineTo(...p.pts[i]); });
    ctx.lineTo(...pointAt(p, to));
    ctx.stroke();
  }

  function live(ctx, p, from, to, rgb, width) {
    stroke(ctx, p, from, to, `rgba(${rgb},.07)`, width * 7);
    stroke(ctx, p, from, to, `rgba(${rgb},.16)`, width * 3.2);
    stroke(ctx, p, from, to, `rgb(${rgb})`, width);
  }

  function ring(ctx, x, y, r, colour, width, inside) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    if (inside) { ctx.fillStyle = inside; ctx.fill(); }
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  /* Shifts a path sideways, keeping its corners parallel, the way tracks are
     routed side by side on a board. */
  function shift(pts, off) {
    const normal = (a, b) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    };
    return pts.map((p, i) => {
      const n1 = normal(pts[Math.max(0, i - 1)], pts[Math.max(1, i)]);
      const n2 = normal(pts[Math.min(pts.length - 2, i)], pts[Math.min(pts.length - 1, i + 1)]);
      const k = off / (1 + n1[0] * n2[0] + n1[1] * n2[1]);
      return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
    });
  }

  /* `count` parallel tracks around one centre line; `trim(i)` staggers the ends. */
  function bundle(centre, count, trim) {
    return Array.from({ length: count }, (_, i) => {
      const pts = shift(centre, i - (count - 1) / 2);
      const [a, b] = pts.slice(-2);
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const t = Math.min(trim(i), l - 0.5) / l;
      pts[pts.length - 1] = [b[0] + (a[0] - b[0]) * t, b[1] + (a[1] - b[1]) * t];
      return pts;
    });
  }

  /* ---------- Hero: the attack path ---------- */

  /* All in board units: x counts from the route's exit, y from the top.
     One track in the main bundle is the route; its neighbours all dead-end. */
  function board(small, U) {
    const { R, L, H, top, room } = U;
    if (small) {
      const y = top + room * 0.17, end = top + room * 0.5;
      const main = bundle([[-L - 2, y], [-14, y], [-9, y + 5], [-9, end]], 7, (i) => i * 1.5);
      const [x] = main[0].pop();
      return {
        route: [...main[0], [x, end], [0, end - x], [0, H + 1]],
        gate: Math.min(end - x + 2.5, H - 4),
        tracks: [
          ...main.slice(1),
          ...bundle([[-L - 2, top + room * 0.44], [-20, top + room * 0.44]], 4, (i) => i * 1.7),
          ...bundle([[R + 2, top + room * 0.16], [-2, top + room * 0.16]], 4, (i) => i * 1.2),
        ],
      };
    }
    const y = Math.max(5.5, H * 0.1), end = H * 0.47, on = 6;
    const main = bundle([[R + 3, y], [21, y], [16, y + 5], [12, y + 5], [6, y + 11], [6, end]], 9, (i) => Math.abs(i - on) * 1.7);
    const [x] = main[on].pop();
    return {
      route: [...main[on], [x, end], [0, end + x], [0, H + 1]],
      gate: H * 0.645,
      tracks: [
        ...main.filter((_, i) => i !== on),
        ...bundle([[R + 2, H * 0.4], [22, H * 0.4], [19, H * 0.4 + 3], [13.5, H * 0.4 + 3]], 5, (i) => (4 - i) * 1.4),
        ...bundle([[R + 2, H * 0.79], [17, H * 0.79], [12, H * 0.79 + 5], [5, H * 0.79 + 5]], 7, (i) => (6 - i) * 1.5),
        ...bundle([[-10.5, -2], [-10.5, H * 0.08], [-16.5, H * 0.08 + 6], [-34, H * 0.08 + 6]], 6, (i) => i * 2.2),
        ...bundle([[-3.5, -2], [-3.5, H * 0.3]], 4, (i) => i * 2),
      ],
    };
  }

  function hero() {
    const root = document.getElementById("hero");
    const canvas = root.querySelector(".scene");
    const words = [...root.querySelectorAll(".verdict span")];
    /* Seconds: the route is found, then cut, then tried again. */
    const T = { found: 2, through: 3.4, cut: 4.3, sealed: 5.3, retry: 5.1, stopped: 6.2, end: 7 };
    let view, base, unit, tracks, route, gateAt, speed, pulses, extra = [], t0 = 0, running = false;

    function layout() {
      view = fit(canvas);
      const { w, h, dpr } = view;
      const small = isSmall();
      const text = root.querySelector(".hero-text");
      unit = small ? clamp(w / 42, 8, 13) : clamp(w / 96, 10, 22);
      const x0 = w * ROUTE_X();
      const top = small ? (text.offsetTop + text.offsetHeight + 16) / unit : 0;
      const H = h / unit;
      const plan = board(small, { R: (w - x0) / unit, L: x0 / unit, H, top, room: H - top });
      const toPx = (pts) => path(pts.map(([x, y]) => [x0 + x * unit, y * unit]));

      /* Tracks never run behind words. */
      const pad = unit * 0.9;
      const blocks = [text, root.querySelector(".verdict"), document.querySelector(".wordmark")].map((el) => {
        const b = el.getBoundingClientRect(), o = canvas.getBoundingClientRect();
        return [b.left - o.left - pad, b.top - o.top - pad, b.right - o.left + pad, b.bottom - o.top + pad];
      });
      const clear = (p) => {
        for (let s = 0; s <= p.len; s += 4) {
          const [x, y] = pointAt(p, s);
          if (blocks.some(([l, t, r, b]) => x > l && x < r && y > t && y < b)) return false;
        }
        return true;
      };
      tracks = plan.tracks.map(toPx).filter(clear);
      route = toPx(plan.route);
      const gateY = plan.gate * unit;
      gateAt = route.len - (route.pts[route.pts.length - 1][1] - gateY);
      speed = route.len / (T.through - T.found);

      const rng = random(5);
      pulses = tracks
        .map((p) => ({ p, start: rng() * 2.6, v: speed * (0.6 + rng() * 0.35), keep: rng() }))
        .filter((q) => q.keep > 0.25);

      base = document.createElement("canvas");
      base.width = canvas.width; base.height = canvas.height;
      const g = base.getContext("2d");
      g.scale(dpr, dpr);
      g.lineJoin = "round";
      g.fillStyle = NIGHT.ground;
      g.fillRect(0, 0, w, h);
      for (const p of [...tracks, route]) stroke(g, p, 0, p.len, `rgba(${NIGHT.trace},.42)`, 1.15);
      for (const p of tracks) ring(g, ...p.pts[p.pts.length - 1], unit * 0.27, `rgba(${NIGHT.trace},.75)`, 1.15, NIGHT.ground);
    }

    function comet(ctx, p, head, rgb, limit = p.len) {
      const tail = unit * 6;
      for (let i = 0; i < 8; i++) {
        const b = Math.min(head - (tail * i) / 8, limit), a = Math.min(head - (tail * (i + 1)) / 8, limit);
        stroke(ctx, p, a, b, `rgba(${rgb},${0.95 * Math.pow(1 - i / 8, 1.6)})`, 2);
      }
    }

    /* A pulse runs to the end of its track and goes out. */
    function run(ctx, p, head, v, rgb, limit = p.len) {
      if (head <= 0) return;
      comet(ctx, p, head, rgb, limit);
      const after = (head - limit) / v;
      if (after > 0 && after < 0.5) {
        const k = after / 0.5;
        ring(ctx, ...pointAt(p, limit), unit * (0.27 + 0.75 * ease(k)), `rgba(${rgb},${0.9 * (1 - k)})`, 1.6);
      }
    }

    function draw(t) {
      const { ctx, w, h } = view;
      ctx.lineCap = "butt";
      ctx.drawImage(base, 0, 0, w, h);

      for (const q of pulses) run(ctx, q.p, (t - q.start) * q.v, q.v, NIGHT.pulse);

      const gap = unit * 1.5;
      if (t > T.found) {
        const head = (t - T.found) * speed;
        const open = ease(ramp(t, T.cut, T.cut + 0.3));
        const k = ramp(t, T.cut + 0.15, T.sealed);
        const upTo = gateAt - gap * open, from = gateAt + gap * open;
        const tealTop = gateAt - gateAt * k, tealEnd = gateAt + (route.len - gateAt) * k;

        /* Wipe the resting track out of the gap before drawing the switch. */
        if (open > 0) stroke(ctx, route, upTo, from, NIGHT.ground, 5);
        live(ctx, route, 0, Math.min(head, upTo, tealTop), NIGHT.red, 2.4);
        live(ctx, route, Math.max(from, tealEnd), head, NIGHT.red, 2.4);
        if (k > 0) {
          live(ctx, route, tealTop, upTo, NIGHT.teal, 2.4);
          live(ctx, route, from, tealEnd, NIGHT.teal, 2.4);
        }
        if (head < route.len + unit * 6) comet(ctx, route, head, NIGHT.pulse);

        if (open > 0) {
          /* A switch, opened: the way through is physically gone. */
          const [gx, gy] = pointAt(route, from);
          const [ux, uy] = pointAt(route, upTo);
          const colour = `rgb(${k > 0 ? NIGHT.teal : NIGHT.red})`;
          const a = -Math.PI / 2 - open * 0.72;
          ctx.lineCap = "round";
          ctx.strokeStyle = colour;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(gx, gy);
          ctx.lineTo(gx + Math.cos(a) * gap * 2.1, gy + Math.sin(a) * gap * 2.1);
          ctx.stroke();
          ring(ctx, gx, gy, unit * 0.32, colour, 2, NIGHT.ground);
          ring(ctx, ux, uy, unit * 0.32, colour, 2, NIGHT.ground);
          ctx.lineCap = "butt";
        }
        const v = (gateAt - gap) / (T.stopped - T.retry);
        run(ctx, route, (t - T.retry) * v, v, NIGHT.pulse, gateAt - gap);
      }
      for (const e of extra) run(ctx, e.p, e.from + (t - e.at) * speed * 0.7, speed * 0.7, NIGHT.pulse, e.limit);

      words[0].classList.toggle("on", t > T.through - 0.1);
      words[1].classList.toggle("on", t > T.cut + 0.5);
      words[2].classList.toggle("on", t > T.stopped);
    }

    function frame(now) {
      const t = (now - t0) / 1000;
      extra = extra.filter((e) => (t - e.at) * speed * 0.7 < e.limit - e.from + unit * 6 + speed * 0.4);
      draw(t);
      if (t < T.end || extra.length) requestAnimationFrame(frame);
      else running = false;
    }
    function wake() {
      if (!running) { running = true; requestAnimationFrame(frame); }
    }

    /* A click sends a probe down the nearest track. It never gets through. */
    function probe(e) {
      const t = (performance.now() - t0) / 1000;
      if (e.target.closest("a") || t < T.end || extra.length > 8) return;
      const o = canvas.getBoundingClientRect();
      const mx = e.clientX - o.left, my = e.clientY - o.top;
      let best = { d: unit * 9 };
      for (const p of [...tracks, route]) {
        const limit = p === route ? gateAt - unit * 1.5 : p.len;
        for (let s = 0; s <= limit; s += 6) {
          const [x, y] = pointAt(p, s);
          const d = Math.hypot(x - mx, y - my);
          if (d < best.d) best = { d, p, s, limit };
        }
      }
      if (!best.p) return;
      extra.push({ p: best.p, limit: best.limit, from: Math.max(0, best.s - unit * 8), at: t });
      wake();
    }

    layout();
    if (calm) {
      draw(99);
    } else {
      t0 = performance.now();
      wake();
      root.addEventListener("click", probe);
    }
    return () => {
      layout();
      extra = [];
      if (!running) draw(99);
    };
  }

  /* ---------- Verified findings: the signal grid ---------- */

  function proven() {
    const root = document.getElementById("proven");
    const canvas = root.querySelector(".scene");
    const field = root.querySelector(".field");
    const marks = [...root.querySelectorAll(".mark")];
    const steps = [...root.querySelectorAll(".steps li")];
    if (!calm) root.classList.add("is-live");
    let view, dots, line, g;

    function layout() {
      view = fit(canvas);
      const { w, h } = view;
      const small = isSmall();
      const x0 = w * ROUTE_X();
      const top = field.offsetTop, tall = field.offsetHeight;
      g = small ? clamp(w / 25, 13, 22) : clamp(w / 66, 15, 34);
      const rows = Math.floor((tall - g * 1.6) / g);
      const y0 = top + (tall - (rows - 1) * g) / 2;
      const snap = (fx, fy) => [
        x0 + Math.round((fx * w - x0) / g) * g,
        y0 + Math.round(fy * (rows - 1)) * g,
      ];

      const real = (small ? [[0.24, 0.12], [0.66, 0.4], [0.26, 0.66]] : [[0.17, 0.36], [0.45, 0.5], [0.84, 0.34]])
        .map(([x, y]) => snap(x, y));
      real.forEach(([x, y], i) => {
        marks[i].style.left = `${x - field.offsetLeft}px`;
        marks[i].style.top = `${y - top + g * 2.5}px`;
      });

      /* The route sits on the same lattice, stepping aside at 45 degrees. */
      const step = (small ? -1 : 2) * g, bottom = y0 + (rows - 1) * g;
      line = path([[x0, -2], [x0, y0 + g], [x0 + step, y0 + g + Math.abs(step)],
        [x0 + step, bottom - g - Math.abs(step)], [x0, bottom - g], [x0, h + 2]]);
      const near = [];
      for (let s = 0; s < line.len; s += g / 3) near.push(pointAt(line, s));

      const labels = marks.map((m) => {
        const x = field.offsetLeft + m.offsetLeft - m.offsetWidth / 2, y = top + m.offsetTop;
        return [x, y - 4, x + m.offsetWidth, y + m.offsetHeight + 4];
      });

      const rng = random(41);
      const far = Math.hypot(w, tall) * (small ? 0.5 : 0.36);
      dots = [];
      for (let r = 0; r < rows; r++) {
        const y = y0 + r * g;
        for (let c = -Math.ceil(x0 / g); x0 + c * g < w + g; c++) {
          const x = x0 + c * g;
          const size = rng(), jitter = rng();
          if (near.some(([lx, ly]) => Math.hypot(lx - x, ly - y) < g * 0.75)) continue;
          const d = Math.min(...real.map(([a, b]) => Math.hypot(a - x, b - y)));
          dots.push({
            x, y,
            under: labels.some(([l, t, r2, b]) => x > l && x < r2 && y > t && y < b),
            r: g * (0.09 + 0.13 * size),
            heat: d < g * 2.3 ? 0.46 * Math.exp(-((d / g) ** 2) / 2) : 0,
            /* The field closes in on the points that matter. */
            goes: 0.6 - 0.42 * clamp(d / far) + (jitter - 0.5) * 0.1,
          });
        }
      }
    }

    let shown = -1;
    function draw(p) {
      if (p === shown) return;
      shown = p;
      const { ctx, w, h } = view;
      ctx.clearRect(0, 0, w, h);
      const lit = ease(ramp(p, 0.64, 0.8));

      for (const d of dots) {
        ctx.beginPath();
        if (d.heat) {
          /* Real from the start: red among the blue, waiting to be proven. */
          ctx.fillStyle = `rgb(${DAY.red})`;
          ctx.arc(d.x, d.y, Math.max(0.01, d.r + (d.heat * g - d.r) * lit), 0, Math.PI * 2);
          ctx.fill();
          continue;
        }
        const off = ramp(p, d.goes, d.goes + 0.035);
        const tried = ramp(p, d.goes - 0.035, d.goes) * (1 - off);
        const r = d.r * (1 + tried * 0.9) * (1 - off) + 1.1 * off;
        ctx.fillStyle = `rgba(${DAY.dot},${(0.8 - 0.52 * off) * (d.under ? 1 - lit : 1)})`;
        ctx.arc(d.x, d.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      stroke(ctx, line, 0, line.len * (0.3 + 0.7 * ramp(p, 0, 0.85)), `rgb(${DAY.teal})`, 2.4);

      marks.forEach((m) => m.classList.toggle("on", lit > 0.6));
      const now = p < 0.18 ? 0 : p < 0.64 ? 1 : 2;
      steps.forEach((s, i) => s.classList.toggle("now", i === now));
    }

    const progress = () => {
      if (calm) return 1;
      const b = root.getBoundingClientRect();
      return clamp(-b.top / (b.height - innerHeight));
    };

    layout();
    draw(progress());
    if (!calm) {
      let queued = false;
      addEventListener("scroll", () => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; draw(progress()); });
      }, { passive: true });
    }
    return () => { layout(); shown = -1; draw(progress()); };
  }

  /* ---------- How it works: the route acts out each step ---------- */

  function how() {
    const root = document.getElementById("how-it-works");
    const canvas = root.querySelector(".scene");
    const title = root.querySelector("h2");
    const names = [...root.querySelectorAll(".stages h3")];
    let view, route, u, x, stops, span;

    /* Horizontal runs count for little, so the line keeps pace with the scroll. */
    const cost = (a, b) => Math.abs(b[1] - a[1]) + Math.abs(b[0] - a[0]) * 0.12;

    function layout() {
      view = fit(canvas);
      const { w, h } = view;
      const o = root.getBoundingClientRect();
      const small = isSmall();
      const x0 = w * ROUTE_X();
      const edge = title.getBoundingClientRect().left - o.left;
      u = small ? clamp(w / 62, 5, 6.5) : clamp(w / 94, 9, 22);
      x = edge + u * (small ? 1.6 : 3);
      const ys = names.map((n) => { const b = n.getBoundingClientRect(); return (b.top + b.bottom) / 2 - o.top; });
      const turn = title.getBoundingClientRect().bottom - o.top + u * 3.5;
      const back = ys[4] + (small ? 150 : u * 7);
      const c = u * 2;
      const pts = [[x0, -2], [x0, turn - c], [x0 - c, turn], [x + c, turn], [x, turn + c],
        [x, back - c], [x + c, back], [x0 - c, back], [x0, back + c], [x0, h + 2]];
      route = path(pts);
      const down = route.at[4];
      stops = ys.map((y) => ({ y, s: down + (y - pts[4][1]) }));
      span = [0];
      for (let i = 1; i < pts.length; i++) span.push(span[i - 1] + cost(pts[i - 1], pts[i]));
    }

    function reached() {
      if (calm) return route.len;
      const b = root.getBoundingClientRect();
      const v = clamp((innerHeight * 0.72 - b.top) / (b.height - innerHeight * 0.28)) * span[span.length - 1];
      let i = 1;
      while (i < span.length - 1 && span[i] < v) i++;
      const k = (v - span[i - 1]) / (span[i] - span[i - 1] || 1);
      return route.at[i - 1] + (route.at[i] - route.at[i - 1]) * clamp(k);
    }

    /* A short track leaving the route to the right, ending in a pad. */
    function stub(ctx, y, dy, reach, k, rgb, width, solid) {
      const p = path([[x, y + dy * u - 2 * u], [x + 2 * u, y + dy * u], [x + reach * u, y + dy * u]]);
      stroke(ctx, p, 0, p.len * k, `rgb(${rgb})`, width);
      if (k < 1) return;
      const [ex, ey] = pointAt(p, p.len);
      ring(ctx, ex, ey, u * (solid ? 0.5 : 0.36), `rgb(${rgb})`, width, solid ? `rgb(${rgb})` : DAY.ground);
    }

    let shown = -1;
    function draw(s) {
      if (s === shown) return;
      shown = s;
      const { ctx, w, h } = view;
      ctx.clearRect(0, 0, w, h);
      const [scope, map, attack, prove, fix] = stops;
      const k = (stop, from = 0, to = 90) => ease(ramp(s - stop.s, from, to));
      const teal = `rgb(${DAY.teal})`, blue = `rgb(${DAY.trace})`;
      const gap = u * 1.4;
      const open = k(fix);

      stroke(ctx, route, 0, s, `rgba(${DAY.teal},1)`, 2.4);

      /* Authorize: a boundary is drawn round what may be tested. */
      const size = u * 2.1 * k(scope);
      if (size > 0.5) {
        ctx.strokeStyle = blue;
        ctx.lineWidth = 1.8;
        ctx.strokeRect(x - size, scope.y - size, size * 2, size * 2);
        ring(ctx, x, scope.y, u * 0.5, teal, 2.2, DAY.ground);
      }

      /* Discover: tracks fan out to everything reachable. */
      [[-2.4, 7.5], [-0.8, 9.5], [0.8, 8.5], [2.4, 6.5]].forEach(([dy, reach], i) => {
        stub(ctx, map.y, dy, reach, k(map, i * 14, 80 + i * 14), DAY.trace, 1.8);
      });

      /* Attack: most stop short, one goes further. */
      [[-2.4, 4.5], [-0.8, 5.5], [2.4, 5]].forEach(([dy, reach], i) => {
        stub(ctx, attack.y, dy, reach, k(attack, i * 12, 60 + i * 12), DAY.trace, 1.8);
      });
      stub(ctx, attack.y, 0.8, 11, k(attack, 40, 130), DAY.red, 2.4, true);

      /* Prove: the same mark as a verified finding above. */
      const hit = k(prove, 40, 110);
      stroke(ctx, path([[x, prove.y], [x + u * 4, prove.y]]), 0, u * 4 * k(prove, 0, 50), `rgb(${DAY.red})`, 2.4);
      if (hit > 0) {
        const step = u * 1.45;
        ctx.fillStyle = `rgb(${DAY.red})`;
        for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
          const d2 = a * a + b * b;
          if (d2 > 5.2) continue;
          ctx.beginPath();
          ctx.arc(x + u * 4 + step * (2 + a), prove.y + step * b, step * 0.46 * Math.exp(-d2 / 2) * hit, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      /* Fix and retest: the way through is opened up, as in the hero. */
      if (open > 0) {
        ctx.fillStyle = DAY.ground;
        ctx.fillRect(x - 4, fix.y - gap * open, 8, gap * 2 * open);
        const a = -Math.PI / 2 + open * 0.72;
        ctx.strokeStyle = teal;
        ctx.lineWidth = 2.4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x, fix.y + gap);
        ctx.lineTo(x + Math.cos(a) * gap * 2.1, fix.y + gap + Math.sin(a) * gap * 2.1);
        ctx.stroke();
        ctx.lineCap = "butt";
        ring(ctx, x, fix.y - gap, u * 0.42, teal, 2.2, DAY.ground);
        ring(ctx, x, fix.y + gap, u * 0.42, teal, 2.2, DAY.ground);
      }
    }

    layout();
    draw(reached());
    if (!calm) {
      let queued = false;
      addEventListener("scroll", () => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; draw(reached()); });
      }, { passive: true });
    }
    return () => { layout(); shown = -1; draw(reached()); };
  }

  /* ---------- The offer: each point lights up and is written into the report ---------- */

  function offer() {
    const root = document.getElementById("offer");
    const canvas = root.querySelector(".scene");
    const stage = root.querySelector(".offer-stage");
    const items = [...root.querySelectorAll(".gets li")];
    const sheet = root.querySelector(".sheet");
    const entries = [...sheet.querySelectorAll(".entry")];
    const LIGHT = 420;
    const lit = items.map(() => (calm ? 1 : 0));
    let view, unit, nodes, edge, last = 0, running = false;

    function layout() {
      if (!calm) {
        root.classList.add("is-live", "is-pinned");
        /* 24px of paper shows below the last entry; keep the same again clear at both ends. */
        const need = entries[3].getBoundingClientRect().bottom - stage.querySelector("h2").getBoundingClientRect().top;
        root.classList.toggle("is-pinned", need + 96 <= stage.clientHeight);
      }
      view = fit(canvas);
      const small = isSmall(), o = stage.getBoundingClientRect(), x = view.w * ROUTE_X();
      unit = clamp(view.w / 96, 10, 22);
      /* On wide screens a short track joins each point to the paper. */
      edge = small ? x : sheet.getBoundingClientRect().left - o.left;
      nodes = items.map((li, i) => {
        const b = (small ? li.querySelector("h3") : li).getBoundingClientRect();
        return { x, y: (b.top + b.bottom) / 2 - o.top, rgb: i ? DAY.teal : DAY.red };
      });
    }

    function draw() {
      const { ctx, w, h } = view;
      const teal = `rgb(${DAY.teal})`, r = isSmall() ? 4.5 : unit * 0.42;
      ctx.clearRect(0, 0, w, h);
      nodes.forEach((n, i) => {
        stroke(ctx, path([[n.x, n.y], [edge, n.y]]), 0, (edge - n.x) * ease(lit[i]), `rgb(${n.rgb})`, 2.4);
      });
      stroke(ctx, path([[nodes[0].x, -2], [nodes[0].x, h + 2]]), 0, 1e5, teal, 2.4);
      nodes.forEach((n, i) => {
        const k = ease(lit[i]);
        if (k) {
          ctx.fillStyle = `rgba(${n.rgb},${0.2 * k})`;
          ctx.beginPath();
          ctx.arc(n.x, n.y, r * (1 + 1.7 * k), 0, Math.PI * 2);
          ctx.fill();
        }
        ring(ctx, n.x, n.y, r, teal, 2.2, "#e9edf7");
        if (k) ring(ctx, n.x, n.y, r * (1 + 0.45 * k), `rgba(${n.rgb},${k})`, 2.2, `rgba(${n.rgb},${k})`);
      });
    }

    /* Held still, the points light one by one with the scroll. Where the
       section is too tall for that, things light as they come up the screen. */
    const risen = (el, line = 0.72) => (el.getBoundingClientRect().top < innerHeight * line ? 1 : 0);
    function wanted() {
      if (!root.classList.contains("is-pinned")) return items.map((li) => risen(li));
      const b = root.getBoundingClientRect(), v = -b.top / (b.height - innerHeight);
      return items.map((_, i) => (v > 0.04 + i * 0.22 ? 1 : 0));
    }

    function update() {
      const want = wanted();
      /* Stacked on a phone, the report comes after the list and fills in by itself. */
      const alone = isSmall() && !root.classList.contains("is-pinned");
      items.forEach((li, i) => li.classList.toggle("on", !!want[i]));
      entries.forEach((el, i) => el.classList.toggle("on", !!(alone ? risen(el, 0.85) : want[i])));
      return want;
    }

    function frame(now) {
      const dt = Math.min(now - last, 50), want = update();
      last = now;
      want.forEach((v, i) => { lit[i] = clamp(lit[i] + (v ? dt : -dt) / LIGHT); });
      draw();
      if (want.every((v, i) => v === lit[i])) running = false;
      else requestAnimationFrame(frame);
    }
    function wake() {
      if (running || update().every((v, i) => v === lit[i])) return;
      running = true;
      last = performance.now();
      requestAnimationFrame(frame);
    }

    layout();
    draw();
    if (!calm) {
      addEventListener("scroll", wake, { passive: true });
      wake();
    }
    return () => { layout(); draw(); if (!calm) wake(); };
  }

  /* ---------- Book: the route ends at the button ---------- */

  function book() {
    const root = document.getElementById("book");
    const canvas = root.querySelector(".scene");
    const button = root.querySelector(".button");
    const DRAW = 1.2, LAP = 1.1;
    let view, unit, route, tracks, seen = calm, t0 = 0, held = false, lap0 = 0, running = false;

    function layout() {
      view = fit(canvas);
      const { w, h } = view;
      const small = isSmall();
      const o = root.getBoundingClientRect(), b = button.getBoundingClientRect();
      unit = small ? 9 : clamp(w / 96, 10, 22);
      const x0 = w * ROUTE_X(), y = (b.top + b.bottom) / 2 - o.top, c = unit * 2;
      route = path([[x0, -2], [x0, y - c], [x0 - c, y], [b.right - o.left, y]]);
      const R = (w - x0) / unit, H = h / unit;
      tracks = small ? [] : [
        ...bundle([[R + 2, H * 0.16], [17, H * 0.16], [11, H * 0.16 + 6], [11, H * 0.44]], 9, (i) => Math.abs(i - 5) * 1.7),
        ...bundle([[R + 2, H * 0.76], [16, H * 0.76], [12, H * 0.76 + 4], [4, H * 0.76 + 4]], 6, (i) => (5 - i) * 1.6),
      ].map((pts) => path(pts.map(([px, py]) => [x0 + px * unit, py * unit])));
    }

    function draw(now) {
      const { ctx, w, h } = view;
      ctx.clearRect(0, 0, w, h);
      for (const p of tracks) {
        stroke(ctx, p, 0, p.len, `rgba(${NIGHT.trace},.42)`, 1.15);
        ring(ctx, ...pointAt(p, p.len), unit * 0.27, `rgba(${NIGHT.trace},.75)`, 1.15, NIGHT.ground);
      }
      stroke(ctx, route, 0, route.len, `rgba(${NIGHT.trace},.42)`, 1.15);
      const k = calm ? 1 : seen ? ease(ramp((now - t0) / 1000, 0, DRAW)) : 0;
      live(ctx, route, 0, route.len * k, NIGHT.teal, 2.4);
      if (held && k === 1) {
        /* Pointing at the button sends a pulse down the route to it. */
        const tail = unit * 7;
        const head = (((now - lap0) / 1000) % LAP) / LAP * (route.len + tail);
        for (let i = 0; i < 8; i++) {
          stroke(ctx, route, head - (tail * (i + 1)) / 8, head - (tail * i) / 8, `rgba(${NIGHT.pulse},${0.95 * Math.pow(1 - i / 8, 1.6)})`, 2.6);
        }
      }
      return k === 1;
    }

    function frame(now) {
      const done = draw(now);
      if (!done || held) requestAnimationFrame(frame);
      else running = false;
    }
    function wake() {
      if (!running) { running = true; requestAnimationFrame(frame); }
    }

    layout();
    draw(performance.now());
    if (!calm) {
      const watch = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        watch.disconnect();
        seen = true;
        t0 = performance.now();
        wake();
      }, { threshold: 0.3 });
      watch.observe(root);
      const hold = (on) => () => { held = on; if (on) lap0 = performance.now(); wakeIfSeen(); };
      const wakeIfSeen = () => { if (seen) wake(); };
      button.addEventListener("pointerenter", hold(true));
      button.addEventListener("pointerleave", hold(false));
      button.addEventListener("focus", hold(true));
      button.addEventListener("blur", hold(false));
    }
    return () => { layout(); if (!running) draw(performance.now()); };
  }

  /* ---------- Start ---------- */

  function start() {
    const redraw = [hero(), proven(), how(), offer(), book()];
    let timer, width = innerWidth, height = innerHeight;
    addEventListener("resize", () => {
      /* Phone toolbars change the height slightly while scrolling; ignore that. */
      if (innerWidth === width && Math.abs(innerHeight - height) < 120) return;
      width = innerWidth; height = innerHeight;
      clearTimeout(timer);
      timer = setTimeout(() => redraw.forEach((f) => f()), 120);
    });
  }

  /* Text size decides where the tracks go, so wait briefly for the font. */
  Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 900))]).then(start);
})();
