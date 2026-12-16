const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

$('#year').textContent = new Date().getFullYear();

// Headings rise word by word.
$$('.split').forEach((el) => {
  el.setAttribute('aria-label', el.textContent);
  el.innerHTML = el.textContent.trim().split(/\s+/)
    .map((w, i) => `<span class="w" aria-hidden="true"><span style="--i:${i}">${w}</span></span>`)
    .join(' ');
});

const scrub = $('.scrub');
scrub.innerHTML = scrub.textContent.trim().split(/\s+/).map((w) => `<span>${w}</span>`).join(' ');
const words = [...scrub.children];

const io = new IntersectionObserver((entries) => {
  entries.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.classList.add('in');
    io.unobserve(e.target);
  });
}, { threshold: 0.2 });
$$('.split, .reveal, .rail article').forEach((el) => io.observe(el));

const nav = $('.nav');
const pours = $('.pours');
const rail = $('.rail');
const cards = $$('.stack article');
let lastY = scrollY;
let travel = 0;

function size() {
  travel = Math.max(0, rail.scrollWidth - innerWidth);
  pours.style.height = still ? 'auto' : `${travel + $('.pin').offsetHeight}px`;
  update();
}

function update() {
  const y = scrollY;
  const menuOpen = $('.nav nav').classList.contains('open');
  nav.classList.toggle('solid', y > 40);
  nav.classList.toggle('hide', !menuOpen && y > lastY && y > 300);
  lastY = y;
  if (still) return;

  // Parallax in the hero.
  if (y < innerHeight * 1.2) {
    $$('[data-speed]').forEach((el) => {
      el.style.transform = `translateY(${y * el.dataset.speed}px)`;
    });
  }

  // Story text lights up as it passes.
  const r = scrub.getBoundingClientRect();
  const p = (innerHeight * 0.85 - r.top) / (r.height + innerHeight * 0.3);
  words.forEach((w, i) => w.classList.toggle('on', i / words.length < p));

  // Vertical scroll drives the horizontal rail.
  const x = Math.min(travel, Math.max(0, -pours.getBoundingClientRect().top));
  rail.style.transform = `translateX(${-x}px)`;

  // Stacked cards shrink as the next one covers them.
  cards.slice(0, -1).forEach((card, i) => {
    const gap = cards[i + 1].getBoundingClientRect().top - card.getBoundingClientRect().top;
    const k = Math.min(1, Math.max(0, 1 - gap / card.offsetHeight));
    card.style.transform = `scale(${1 - k * 0.07})`;
  });
}

let queued = false;
addEventListener('scroll', () => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { update(); queued = false; });
}, { passive: true });
addEventListener('resize', size);
document.fonts.ready.then(size);
size();

const burger = $('.burger');
function setMenu(open) {
  burger.setAttribute('aria-expanded', open);
  $('.nav nav').classList.toggle('open', open);
  nav.classList.toggle('solid', open || scrollY > 40);
}
burger.addEventListener('click', () => setMenu(burger.getAttribute('aria-expanded') !== 'true'));
$$('.nav nav a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
