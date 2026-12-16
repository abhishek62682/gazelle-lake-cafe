/* Animations and interactions. Timing values live in fx.js. */
(() => {
  const FX = window.GL_FX || {};
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const visible = el => el.getClientRects().length > 0;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const config = el => {
    for (const c of el.classList) if (FX[c]) return FX[c];
    // text blocks are keyed by their text style preset
    const t = el.querySelector(':scope > .framer-text');
    if (t) for (const c of t.classList) if (FX[c]) return FX[c];
    return {};
  };

  /* Sample a spring (mass 1) into keyframe progress values */
  function spring(stiffness, damping) {
    const out = []; let x = 0, v = 0; const dt = 1 / 600;
    for (let i = 0; i < 6000; i++) {
      v += (stiffness * (1 - x) - damping * v) * dt; x += v * dt;
      if (i % 10 === 0) out.push(x);
      if (i > 60 && Math.abs(1 - x) < .002 && Math.abs(v) < .02) break;
    }
    out.push(1);
    return { values: out, duration: out.length * 1000 / 60 };
  }

  /* Elements that both appear and scroll keep the appear effect only, as the reference does.
     Elements driven by scroll drop the static starting transform baked into the markup. */
  Object.entries(FX).forEach(([cls, c]) => {
    if (!c.scroll || c.delay !== undefined || reduced) return;
    $$('.' + cls).forEach(el => {
      delete el.dataset.appear;
      el.style.transform = el.style.transform.replace(/translateX\(-?[\d.]+px\)|translateY\(-?[\d.]+px\)|scale\([\d.]+\)/g, '').trim();
    });
  });

  /* Spring given as duration (s) and bounce, turned into a CSS easing */
  function springEase(duration, bounce) {
    const k = (2 * Math.PI / duration) ** 2;
    const s = spring(k, 2 * (1 - bounce) * Math.sqrt(k));
    const ok = CSS.supports('animation-timing-function', 'linear(0, 1)');
    return { duration: s.duration, easing: ok ? `linear(${s.values.map(v => v.toFixed(4)).join(',')})` : 'cubic-bezier(.3,1.15,.5,1)' };
  }
  const HOVER = springEase(.4, .2), ROLL = springEase(.4, 0);

  /* ---------- Appear on scroll ---------- */
  const appearIO = new IntersectionObserver(entries => entries.forEach(en => {
    if (!en.isIntersecting) return;
    const el = en.target; appearIO.unobserve(el);
    const from = JSON.parse(el.dataset.appear), c = config(el);
    const s = spring(400, c.damping || 70);
    // 0.6x of the reference timing so content is readable sooner
    const delay = 500 * ((c.delay || 0) + (c.stagger ? c.stagger * ([...el.parentNode.children].indexOf(el) % 4) : 0));
    el.style.opacity = el.dataset.opacity || '';
    const end = +getComputedStyle(el).opacity;
    const frames = s.values.map(p => {
      const f = { opacity: Math.max(0, Math.min(1, end * p)) };
      f.translate = `${(from.x || 0) * (1 - p)}px ${(from.y || 0) * (1 - p)}px`;
      if (from.s != null) f.scale = String(from.s + (1 - from.s) * p);
      return f;
    });
    const opts = { duration: s.duration * .6, delay, fill: 'backwards' };
    // translate/scale are added on top of scroll and loop motion
    el.animate(frames.map(({ opacity }) => ({ opacity })), opts);
    el.animate(frames.map(({ translate, scale }) => scale ? { translate, scale } : { translate }), { ...opts, composite: 'add' });
  }), { threshold: 0, rootMargin: '0px 0px 120px 0px' });

  if (!reduced) $$('[data-appear]').forEach(el => {
    el.dataset.opacity = el.style.opacity;
    el.style.opacity = '0';
    appearIO.observe(el);
  });

  /* ---------- Headings longer than the original are scaled to fit the screen ---------- */
  function fitHeadings() {
    $$('h1.framer-text, h2.framer-text, h3.framer-text').forEach(h => {
      if (!/gazelle/i.test(h.textContent) || !visible(h)) return;
      h.style.zoom = '';
      const range = document.createRange(); range.selectNodeContents(h);
      const width = Math.max(...[...range.getClientRects()].map(r => r.width));
      const room = document.documentElement.clientWidth - 56;
      if (width > room) h.style.zoom = (room / width).toFixed(3);
    });
  }
  document.fonts.ready.then(fitHeadings);
  addEventListener('resize', fitHeadings);

  /* ---------- Looping motion (floating, rocking, spinning) ---------- */
  function loop(el, l) {
    const t = l.to, end = {}, start = {};
    if (t.r) { start.rotate = '0deg'; end.rotate = t.r + 'deg'; }
    if (t.x || t.y) { start.translate = '0px 0px'; end.translate = `${t.x || 0}px ${t.y || 0}px`; }
    if (!Object.keys(end).length) return null;
    let frames = [start, end], duration = l.dur * 1000, easing = 'linear';
    if (l.spring) {
      const s = spring(220, 18);
      frames = s.values.map(p => ({ rotate: (t.r || 0) * p + 'deg' }));
      duration = s.duration;
    }
    const pause = (l.pause || 0) * 1000;
    if (pause) {
      const total = duration + pause;
      frames = frames.map((f, i) => ({ ...f, offset: (i / (frames.length - 1)) * duration / total }));
      frames.push({ ...frames[frames.length - 1], offset: 1 });
      duration = total;
    }
    return el.animate(frames, { duration, easing, iterations: Infinity, direction: l.mirror ? 'alternate' : 'normal', composite: 'add' });
  }
  if (!reduced) {
    const loopIO = new IntersectionObserver(es => es.forEach(e => e.target._loop && e.target._loop[e.isIntersecting ? 'play' : 'pause']()));
    Object.entries(FX).forEach(([cls, c]) => c.loop && $$('.' + cls).forEach(el => {
      el._loop = loop(el, c.loop); if (el._loop) loopIO.observe(el);
    }));
  }

  /* ---------- Scroll-linked transforms (stacked cards, sliding testimonials) ---------- */
  const scrollers = [];
  Object.entries(FX).forEach(([cls, c]) => c.scroll && c.delay === undefined && $$('.' + cls).forEach(el => scrollers.push({ el, t: c.scroll, cur: null, vel: {} })));
  const byName = n => $$(`[data-framer-name="${n}"]`).find(visible);
  const KEYS = { o: 1, x: 0, y: 0, s: 1 };
  function target(item) {
    const t = item.t;
    if (!t[1] || !t[1].ref) { // page-progress transform
      const p = scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight);
      return mix(t[0], t[1], Math.max(0, Math.min(1, p)));
    }
    let value = mix(t[0], t[0], 0), next = Infinity;
    const stops = [];
    for (let i = t.length - 1; i > 0; i--) {
      const r = byName(t[i].ref); if (!r) return null;
      const box = r.getBoundingClientRect(), top = box.top + scrollY - innerHeight;
      const a = Math.max(0, top), b = Math.max(a, Math.min(top + box.height, next - 1));
      stops.unshift([a, b]); next = top;
    }
    stops.forEach(([a, b], i) => {
      if (scrollY <= a) return;
      const p = b > a ? Math.min(1, (scrollY - a) / (b - a)) : 1;
      value = mix(t[i], t[i + 1], p);
    });
    return value;
  }
  function mix(a, b, p) {
    const o = {};
    for (const k in KEYS) { const x = a[k] ?? KEYS[k], y = b[k] ?? KEYS[k]; o[k] = x + (y - x) * p; }
    return o;
  }
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    for (const it of scrollers) {
      if (!visible(it.el)) continue;
      const goal = target(it); if (!goal) continue;
      if (!it.cur) it.cur = { ...goal };
      else for (let i = 0; i < 8; i++) for (const k in KEYS) { // spring: stiffness 500, damping 60
        const h = dt / 8;
        it.vel[k] = (it.vel[k] || 0) + (500 * (goal[k] - it.cur[k]) - 60 * (it.vel[k] || 0)) * h;
        it.cur[k] += it.vel[k] * h;
      }
      const c = it.cur, st = it.el.style;
      st.translate = `${c.x.toFixed(2)}px ${c.y.toFixed(2)}px`;
      st.scale = c.s.toFixed(4);
      st.opacity = c.o.toFixed(3);
    }
    tickers.forEach(t => t(dt));
    requestAnimationFrame(frame);
  }

  /* ---------- Marquee ---------- */
  const tickers = $$('[data-framer-name="Ticker Sections"] ul').map(ul => {
    const items = [...ul.children];
    for (let n = 0; n < 3; n++) items.forEach(li => { const c = li.cloneNode(true); c.setAttribute('aria-hidden', 'true'); ul.appendChild(c); });
    let x = 0;
    return dt => {
      const first = ul.children[0], copy = ul.children[items.length];
      if (!visible(ul) || !copy) return;
      const span = copy.offsetLeft - first.offsetLeft;
      x = (x + 50 * dt) % (span || 1);
      ul.style.transform = `translateX(${-x}px)`;
    };
  });
  requestAnimationFrame(frame);

  /* ---------- Hover variants: toggle the variant class and tween the layout change ---------- */
  const hoverClasses = new Set();
  for (const sheet of document.styleSheets) {
    let rules; try { rules = sheet.cssRules; } catch { continue; }
    const walk = list => [...list].forEach(r => {
      if (r.selectorText) for (const m of r.selectorText.matchAll(/\.(framer-v-[\w-]+)\.hover/g)) hoverClasses.add(m[1]);
      if (r.cssRules) walk(r.cssRules);
    });
    walk(rules);
  }
  function tween(root, change) {
    const nodes = $$('*', root).filter(n => !n.closest('svg'));
    const before = nodes.map(n => n.getBoundingClientRect());
    change();
    const after = nodes.map(n => n.getBoundingClientRect());
    const moved = new Map();
    nodes.forEach((n, i) => {
      let dx = before[i].left - after[i].left, dy = before[i].top - after[i].top;
      // only animate what a node moved beyond its parent
      for (let p = n.parentNode; p && p !== root; p = p.parentNode) if (moved.has(p)) { dx -= moved.get(p)[0]; dy -= moved.get(p)[1]; break; }
      if (Math.abs(dx) < .5 && Math.abs(dy) < .5) return;
      moved.set(n, [before[i].left - after[i].left, before[i].top - after[i].top]);
      n.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }], { ...HOVER, composite: 'add' });
    });
  }
  hoverClasses.forEach(cls => $$('.' + cls).forEach(el => {
    el.addEventListener('pointerenter', e => e.pointerType === 'mouse' && tween(el, () => el.classList.add('hover')));
    el.addEventListener('pointerleave', () => el.classList.contains('hover') && tween(el, () => el.classList.remove('hover')));
  }));

  /* ---------- Rolling text on nav links ---------- */
  function prepareRoll(p) {
    p.classList.add('gl-roll');
    const spans = $$(':scope > span', p);
    spans.forEach((s, i) => {
      s.style.transition = `transform ${ROLL.duration}ms ${ROLL.easing}`;
      s.style.transitionDelay = (i / spans.length * .14) + 's';
    });
    (p.closest('a') || p).classList.add('gl-roll-host');
  }
  $$('p[class^="rolling-text-inner"]').forEach(prepareRoll);

  /* ---------- Mobile menu ---------- */
  const LINKS = [['About', 'about.html'], ['Menu', 'menu.html'], ['Blog', 'blog.html'], ['Contact', 'contact.html']];
  const lists = () => '<div class="framer-gbRAy framer-MQ7Fg framer-1v60riq framer-v-1v60riq"><div class="framer-5g90v2"><div class="framer-i3dvv9">' +
    LINKS.map(([t, h]) => `<a href="${h}" aria-label="${t}"><p class="gl-p">${[...t].map(ch => `<span aria-hidden="true">${ch}</span>`).join('')}</p></a>`).join('') +
    '</div></div></div>';
  function panel(cls) {
    const d = document.createElement('div');
    d.className = 'gl-drop ' + cls; d.innerHTML = lists();
    $$('.gl-p', d).forEach(prepareRoll);
    return d;
  }

  $$('input[aria-label="Toggle menu"]').forEach(input => {
    const label = input.parentNode, svg = label.querySelector('svg'), paths = $$('path', svg);
    const nav = label.closest('[data-framer-name="Phone"]');
    if (!nav) return;
    const host = nav.querySelector('[data-framer-name="Nav"]') || nav;
    const menu = panel('gl-mobile');
    nav.style.position = 'relative'; nav.appendChild(menu);
    const ease = 'cubic-bezier(.4,0,.2,1)';
    input.addEventListener('change', () => {
      const open = input.checked;
      menu.classList.toggle('gl-open', open);
      svg.style.transform = open ? 'rotate(-45deg)' : 'rotate(0deg)';
      svg.style.transition = `transform .6s ${ease}`;
      paths.forEach((p, i) => {
        p.style.transition = `stroke-dasharray .6s ${ease}, stroke-dashoffset .6s ${ease}`;
        if (i === 0) { p.style.strokeDasharray = open ? '20 300' : '12 63'; p.style.strokeDashoffset = open ? '-32.42px' : '0px'; }
      });
    });
  });

  /* ---------- FAQ accordion ---------- */
  const items = $$('[data-framer-name="Open"][tabindex], [data-framer-name="Close"][tabindex]');
  if (items.length) {
    const openImg = document.querySelector('[data-framer-name="Open"] [data-framer-name="Icon"] img, [data-framer-name="Open"] .framer-1ei3abm img');
    const closedImg = document.querySelector('[data-framer-name="Close"] .framer-1ei3abm img');
    const icons = { open: openImg && openImg.outerHTML, closed: closedImg && closedImg.outerHTML };
    // every closed question uses the same answer text on the reference
    const source = items.find(el => el.querySelector('.framer-t0fo5z'));
    const answer = source && source.querySelector('.framer-t0fo5z').cloneNode(true);
    function set(el, open) {
      if ((el.getAttribute('aria-expanded') === 'true') === open) return;
      const from = el.offsetHeight;
      el.getAnimations().forEach(a => a.cancel());
      el.classList.toggle('framer-v-ty0262', open);
      el.classList.toggle('framer-v-1t2kioy', !open);
      el.dataset.framerName = open ? 'Open' : 'Close';
      el.setAttribute('aria-expanded', String(open));
      const icon = el.querySelector('.framer-1ei3abm'), html = icons[open ? 'open' : 'closed'];
      if (icon && html) icon.innerHTML = html;
      const body = el.querySelector('.framer-t0fo5z');
      if (open && !body && answer) el.appendChild(answer.cloneNode(true));
      if (!open && body) body.remove();
      el.animate([{ height: from + 'px' }, { height: el.offsetHeight + 'px' }], HOVER);
    }
    items.forEach(el => {
      el.classList.add('gl-faq');
      el.setAttribute('role', 'button');
      el.setAttribute('aria-expanded', String(el.dataset.framerName === 'Open'));
      const list = el.closest('[data-framer-name="Question 01"]') || el.parentNode.parentNode;
      const toggle = () => {
        const open = el.getAttribute('aria-expanded') !== 'true';
        if (open) items.filter(o => o !== el && list.contains(o)).forEach(o => set(o, false));
        set(el, open);
      };
      el.addEventListener('click', toggle);
      el.addEventListener('keydown', e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), toggle()));
    });
  }

  /* ---------- Menu page tabs (highlight only, as on the reference) ---------- */
  $$('[data-framer-name="Menu Tab"]').forEach(bar => {
    const tabs = $$('[tabindex]', bar);
    const active = tabs.find(t => t.dataset.framerName === 'Active');
    const icon = active && active.querySelector(':scope > img');
    const activeClass = 'framer-v-1q5re8c', idle = 'framer-v-52kmnl';
    const idleBg = 'rgba(0, 0, 0, 0)', activeStyle = active && active.getAttribute('style');
    tabs.forEach(tab => tab.addEventListener('click', () => tween(bar, () => {
      tabs.forEach(t => {
        const on = t === tab;
        t.classList.toggle(activeClass, on); t.classList.toggle(idle, !on);
        t.dataset.framerName = on ? 'Active' : 'Default';
        if (on && activeStyle) t.setAttribute('style', activeStyle); else t.style.backgroundColor = idleBg;
      });
      if (icon) tab.prepend(icon);
    })));
  });

  /* ---------- Forms: open WhatsApp with the message filled in (no server needed) ---------- */
  const WHATSAPP = 'https://wa.me/971542204664?text=';
  $$('form').forEach(form => form.addEventListener('submit', e => {
    e.preventDefault();
    const value = name => (form.querySelector(`[name="${name}"]`)?.value || '').trim();
    const contact = form.querySelector('textarea');
    const text = contact
      ? `Hello Gazelle Lake,\n\n${value('MESSAGE')}\n\nName: ${value('Name')}\nEmail: ${value('Email')}`
      : `Hello Gazelle Lake, please add me to your news and offers. My email is ${value('Email')}`;
    window.open(WHATSAPP + encodeURIComponent(text), '_blank', 'noopener');
    let note = form.nextElementSibling?.classList.contains('gl-note') ? form.nextElementSibling : null;
    if (!note) { note = document.createElement('p'); note.className = 'gl-note'; note.setAttribute('role', 'status'); form.after(note); }
    note.textContent = 'WhatsApp is opening. Press send there to deliver your message.';
  }));
  // buttons that are not real submit buttons still submit their form
  $$('form [role="button"], form [data-framer-name="Submit"]').filter(b => b.type !== 'submit').forEach(b => b.addEventListener('click', () => b.closest('form').requestSubmit()));
})();
