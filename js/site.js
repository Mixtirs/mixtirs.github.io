// Home page behaviour: dark mode, shortcuts, the layered painting, fog and the car.
(() => {
  const root = document.documentElement, $ = s => document.querySelector(s);
  const calm = matchMedia("(prefers-reduced-motion:reduce)");
  const system = matchMedia("(prefers-color-scheme:dark)");
  const atHome = () => !$("#v-home").hidden;

  // ---------- dark mode ----------
  // A choice made here wins; otherwise follow the viewer's theme, then the device.
  const KEY = "na-mode";
  const saved = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
  let chosen = saved();
  const wanted = () => /^(dark|light)$/.test(chosen) ? chosen : root.dataset.theme || (system.matches ? "dark" : "light");
  function paint() {
    const m = wanted();
    if (root.dataset.mode !== m) root.dataset.mode = m;
    $("[data-mode-toggle]").setAttribute("aria-label", m === "dark" ? "Switch to light mode" : "Switch to dark mode");
  }
  function setMode(v) {
    chosen = v === "dark" || v === "light" ? v : wanted() === "dark" ? "light" : "dark";
    try { localStorage.setItem(KEY, chosen); } catch (e) {}
    paint();
  }
  new MutationObserver(paint).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  system.addEventListener("change", paint);
  document.addEventListener("site:theme", e => setMode(e.detail));
  $("[data-mode-toggle]").addEventListener("click", () => setMode("toggle"));
  paint();

  // ---------- shortcuts ----------
  const keys = $(".keys");
  const visit = h => { const a = document.createElement("a"); a.href = "#" + h; a.hidden = true; document.body.append(a); a.click(); a.remove(); };
  const openTerminal = () => document.dispatchEvent(new CustomEvent("site:terminal"));
  const SHORT = {
    h: () => visit("home"), b: () => visit("today"), g: () => visit("glossary"), t: openTerminal, s: () => visit("sudoku-room"),
    d: () => setMode("toggle"), "?": () => keys.showModal()
  };
  document.addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || keys.open) return;
    if (e.target.closest && e.target.closest("input,textarea,select,[contenteditable],#sudoku")) return;
    const run = SHORT[e.key.toLowerCase()];
    if (run) { e.preventDefault(); run(); }
  });
  $("[data-keys]").addEventListener("click", () => keys.showModal());
  keys.addEventListener("click", e => { if (e.target === keys || e.target.closest("[data-close]")) keys.close(); });
  document.querySelectorAll("[data-terminal]").forEach(b => b.addEventListener("click", openTerminal));

  // ---------- painted bands: show each once its picture is there ----------
  document.querySelectorAll(".vista").forEach(v => {
    const test = new Image(); test.onload = () => { v.classList.add("on"); tick(); };
    test.src = "img/" + v.dataset.art + (root.dataset.mode === "dark" ? "-night" : "-day") + ".webp";
  });

  // a link straight to a section: hold it in place while cards and pictures above it load
  const part = location.hash && document.querySelector("#v-home " + CSS.escape(location.hash).replace(/^\\#/, "#"));
  if (part && part.id !== "v-home") {
    const hold = new ResizeObserver(() => part.scrollIntoView({ behavior: "instant" })), drop = () => hold.disconnect();
    hold.observe($("#v-home"));
    ["wheel", "touchstart", "pointerdown", "keydown", "hashchange"].forEach(n => addEventListener(n, drop, { once: true, passive: true }));
    setTimeout(drop, 5000);
  }

  // ---------- depth: scroll and pointer move the layers ----------
  const poster = $(".poster"), layers = [...document.querySelectorAll(".scene .lay")];
  const vistas = [...document.querySelectorAll(".vista i")];
  const drive = $(".drive"), car = $(".drive .z"), wheels = [...document.querySelectorAll(".drive .wheel")];
  const overlook = $(".overlook"), parked = $(".parked");
  const SIDE = [0, 5, 9, 15, 24, 42], DOWN = [.42, .34, .27, .19, .1, 0];
  let mx = 0, tx = 0, queued = false, lastY = 0;

  // the Z faces the way you scroll; shake the page up and down and it does donuts
  const spin = $(".drive .spin"), TURNS = 24, TOP = 780, PULL = 1500, BRAKE = 900; // degrees per second, and per second squared
  let roadX = 0, way = 1, leg = 0, shakes = [], donut = null;
  const park = () => { car.style.transform = `translate3d(${(roadX + (donut ? donut.x : 0)).toFixed(1)}px,${(donut ? donut.y : 0).toFixed(1)}px,0)`; };
  const sheets = {};
  function sheet() { // the rendered angles are only fetched once the car is on screen
    const m = root.dataset.mode === "dark" ? "night" : "day";
    return sheets[m] ||= (() => { const im = new Image(); im.src = `img/z-turn-${m}.webp`; return im.decode().catch(() => { delete sheets[m]; throw 0; }); })();
  }
  function steer(dy) {
    const d = dy < 0 ? -1 : 1;
    if (d !== way) {
      const now = performance.now();
      if (leg > 24) shakes.push(now);
      shakes = shakes.filter(t => now - t < 2600);
      way = d; leg = 0; drive.classList.toggle("back-way", d < 0);
      if (shakes.length >= 4 && drive.classList.contains("on") && !calm.matches) { shakes = shakes.slice(-2); donuts(); }
    }
    leg += Math.abs(dy);
  }
  function donuts() {
    if (donut) { donut.least = Math.min(donut.a + 720, donut.from + 3600); return; }
    const from = way < 0 ? 180 : 0;
    donut = { from, a: from, v: 0, least: from + 1080, x: 0, y: 0, t: 0, smoke: 0 };
    const me = donut;
    sheet().then(() => { me.t = performance.now(); pose(me); drive.classList.add("donut"); requestAnimationFrame(whirl); }, () => { donut = null; });
  }
  function pose(o) {
    const k = Math.round(o.a / 360 * TURNS) % TURNS, q = o.a * Math.PI / 180, q0 = o.from * Math.PI / 180, R = car.offsetWidth * .17;
    spin.style.backgroundPosition = `${k % 6 * 20}% ${(Math.floor(k / 6) * 100 / 3).toFixed(3)}%`;
    spin.style.transform = `translateY(-50%) scale(${(1 + .03 * Math.sin(q)).toFixed(3)})`;
    o.x = -R * (Math.cos(q) - Math.cos(q0)); o.y = R * .1 * Math.sin(q) - 4 * Math.min(1, Math.abs(o.a - o.from) / 60);
  }
  function whirl(now) {
    const o = donut; if (!o) return;
    const dt = Math.min(.05, (now - o.t) / 1000); o.t = now;
    const face = way < 0 ? 180 : 0, stop = face + 360 * Math.ceil((Math.max(o.least, o.a + 1) - face) / 360), left = stop - o.a;
    o.v = left <= o.v * o.v / (2 * BRAKE) ? Math.max(60, o.v - BRAKE * dt) : Math.min(TOP, o.v + PULL * dt);
    const away = !drive.classList.contains("on") || !atHome();
    if (o.v * dt >= left || away) { donut = null; shakes = []; drive.classList.remove("donut"); park(); return; }
    o.a += o.v * dt; pose(o); park();
    if (o.v > 240 && now - o.smoke > 32) { o.smoke = now; puff(o); }
    requestAnimationFrame(whirl);
  }
  function puff(o) {
    const q = o.a * Math.PI / 180, w = car.offsetWidth, s = document.createElement("i"); s.className = "puff";
    s.style.setProperty("--x", (roadX + o.x + w / 2 - Math.cos(q) * w * .4 + (Math.random() - .5) * 10).toFixed(1) + "px");
    s.style.setProperty("--y", (Math.sin(q) * 4).toFixed(1) + "px");
    s.style.setProperty("--dx", (-Math.cos(q) * 22 + (Math.random() - .5) * 18).toFixed(1) + "px");
    s.addEventListener("animationend", () => s.remove()); drive.insertBefore(s, car);
  }
  function tick() { if (!queued) { queued = true; requestAnimationFrame(frame); } }
  function frame() {
    queued = false;
    if (!atHome()) { drive.classList.remove("on"); return; }
    const y = scrollY, H = poster.offsetHeight, vh = innerHeight;
    if (!calm.matches) {
      mx += (tx - mx) * .09;
      if (y < H) layers.forEach((l, i) => { l.style.transform = `translate3d(${(-mx * SIDE[i]).toFixed(2)}px,${(y * DOWN[i]).toFixed(1)}px,0)`; });
      vistas.forEach(v => {
        const r = v.parentNode.getBoundingClientRect();
        if (r.height && r.bottom > 0 && r.top < vh) v.style.transform = `translate3d(0,${((r.top + r.height / 2 - vh / 2) * -.05).toFixed(1)}px,0)`;
      });
      if (Math.abs(tx - mx) > .004 && y < H) tick();
    }
    const end = overlook.getBoundingClientRect(), from = H * .55, to = end.top + y - vh * .8;
    const p = Math.min(1, Math.max(0, (y - from) / Math.max(1, to - from)));
    const onRoad = y > from && end.top > vh * .8;
    if (onRoad && !drive.classList.contains("on")) sheet().catch(() => {});
    drive.classList.toggle("on", onRoad);
    if (Math.abs(y - lastY) > 1) { steer(y - lastY); lastY = y; }
    const x = roadX = p * (innerWidth - car.offsetWidth);
    park();
    wheels.forEach(w => { w.style.transform = `rotate(${(x * 5.5).toFixed(0)}deg)`; });
    if (end.top < vh * .45 || end.bottom <= vh + 260) parked.classList.add("on"); else if (end.top > vh) parked.classList.remove("on");
  }
  addEventListener("scroll", tick, { passive: true });
  addEventListener("resize", tick);
  poster.addEventListener("pointermove", e => { if (e.pointerType !== "touch") { tx = e.clientX / innerWidth * 2 - 1; tick(); } });
  poster.addEventListener("pointerleave", () => { tx = 0; tick(); });
  new MutationObserver(tick).observe($("#v-home"), { attributes: true, attributeFilter: ["hidden"] });
  tick();

  // ---------- fog that parts around the pointer ----------
  const FRAG = `precision mediump float;uniform vec2 R,M;uniform float T,S;uniform vec3 A,B;
float h(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float F(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+vec2(17.1,9.2);a*=.5;}return s;}
void main(){vec2 u=gl_FragCoord.xy/R;float k=R.x/R.y;vec2 q=vec2(u.x*k,u.y),d=q-vec2(M.x*k,M.y);
float o=exp(-dot(d,d)/.05)*S;q-=d*o*1.3;vec2 p=q*vec2(1.15,2.5)+vec2(T*.035,0.);
vec2 w=vec2(F(p+vec2(0.,T*.02)),F(p+vec2(5.2,1.3)-T*.014));float f=F(p+w*1.7+vec2(T*.02,0.));
float e=smoothstep(1.,.3,u.y)*(.55+.45*smoothstep(.5,0.,u.y));
float a=smoothstep(.4,.8,f)*e*(1.-.93*o)*.86;vec3 c=mix(B,A,smoothstep(.3,.75,w.x));gl_FragColor=vec4(c*a,a);}`;
  function fog(box) {
    const cv = document.createElement("canvas"), host = box.parentNode;
    const gl = calm.matches ? null : cv.getContext("webgl", { premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
    const still = () => { cv.remove(); box.classList.add("still"); };
    if (!gl) return still();
    const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const pr = gl.createProgram();
    gl.attachShader(pr, make(gl.VERTEX_SHADER, "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}"));
    gl.attachShader(pr, make(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return still();
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, "p");
    gl.vertexAttribPointer(gl.getAttribLocation(pr, "p"), 2, gl.FLOAT, false, 0, 0);
    const u = {}; for (const k of ["R", "M", "T", "S", "A", "B"]) u[k] = gl.getUniformLocation(pr, k);
    box.append(cv);
    cv.addEventListener("webglcontextlost", e => { e.preventDefault(); dead = true; still(); });
    let seen = false, dead = false, last = 0, slow = 0, x = .5, y = .4, gx = .5, gy = .4, s = 0, gs = 0, gap = 33;
    host.addEventListener("pointermove", e => { const r = box.getBoundingClientRect(); gx = (e.clientX - r.left) / r.width; gy = 1 - (e.clientY - r.top) / r.height; gs = 1; });
    host.addEventListener("pointerleave", () => { gs = 0; });
    function draw(t) {
      if (!seen || dead) return;
      requestAnimationFrame(draw);
      if (document.hidden || t - last < gap) return;
      // a slow machine gets fewer frames, then the still version
      if (last && t - last > 160 && t - last < 2000) { if (++slow > 12) { dead = true; return still(); } } else slow = Math.max(0, slow - 1);
      last = t;
      const W = Math.max(1, Math.round(box.clientWidth * .42)), Hh = Math.max(1, Math.round(box.clientHeight * .42));
      if (cv.width !== W || cv.height !== Hh) { cv.width = W; cv.height = Hh; gl.viewport(0, 0, W, Hh); }
      x += (gx - x) * .12; y += (gy - y) * .12; s += (gs - s) * .05;
      const dark = root.dataset.mode === "dark";
      gl.uniform2f(u.R, W, Hh); gl.uniform2f(u.M, x, y); gl.uniform1f(u.T, t / 1000); gl.uniform1f(u.S, s);
      gl.uniform3fv(u.A, dark ? [.47, .53, .62] : [.975, .965, .955]); gl.uniform3fv(u.B, dark ? [.17, .21, .28] : [.75, .79, .86]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    new IntersectionObserver(es => { const on = es[0].isIntersecting; if (on && !seen) { seen = true; last = 0; requestAnimationFrame(draw); } seen = on; }).observe(box);
  }
  document.querySelectorAll(".mist").forEach(fog);
})();
