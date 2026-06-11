/* ════════════════════════════════════════════════════════
   რაჭა ცენტრი · UI wiring
   ════════════════════════════════════════════════════════ */

import { createViewer } from './viewer.js';
import { ZONES, FLOORS, TOTAL_INDOOR, getZone, zonesByFloor, fmtArea } from './data.js';

const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

let viewer = null;
let selectedId = null;
const pinEls = new Map();

/* ── boot 3D viewer ─────────────────────────────────────── */
const canvas = $('#viewerCanvas');
const loader = $('#viewerLoader');
const pinLayer = $('#pinLayer');

viewer = createViewer(canvas, {
  onSelect: (id) => selectZone(id, { focus: !viewer.isEditMode() }),
  onReady: () => {
    loader.hidden = true;
    buildPins();
    viewer.onFrame(updatePins);
  },
});
viewer.loadModel('assets/model/building.3ds');
window.viewer = viewer; // debug handle

$('#propsTotal').textContent = TOTAL_INDOOR + ' მ² შიდა';

/* ── HTML pin markers projected from the scene ──────────── */
function buildPins() {
  pinLayer.innerHTML = '';
  pinEls.clear();
  ZONES.forEach(z => {
    const el = document.createElement('button');
    el.className = 'zone-pin';
    el.style.setProperty('--pc', z.color);
    el.textContent = z.n;
    el.title = z.name;
    el.setAttribute('aria-label', z.name);
    el.addEventListener('click', () => selectZone(z.id, { focus: true }));
    pinLayer.appendChild(el);
    pinEls.set(z.id, el);
  });
}

function updatePins() {
  const show = viewer.getPinsVisible();
  pinLayer.style.display = show ? 'block' : 'none';
  if (!show) return;
  ZONES.forEach(z => {
    const el = pinEls.get(z.id);
    if (!el) return;
    const p = viewer.pinScreenPos(z.id);
    el.style.left = p.x + 'px';
    el.style.top = p.y + 'px';
    el.classList.toggle('is-behind', p.behind);
  });
}

/* ── mode switch ────────────────────────────────────────── */
$$('.mode-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    $$('.mode-btn').forEach(b => b.classList.toggle('is-on', b === btn));
    viewer.applyMode(btn.dataset.mode);
    if (btn.dataset.mode !== 'zoning' && viewer.isEditMode()) setEdit(false);
  });
});

/* ── side tools ─────────────────────────────────────────── */
const btnRotate = $('#btnRotate'), btnPins = $('#btnPins');
btnRotate.addEventListener('click', () => {
  const v = !viewer.getAutoRotate();
  viewer.setAutoRotate(v);
  btnRotate.classList.toggle('is-on', v);
});
$('#btnReset').addEventListener('click', () => viewer.resetView());
btnPins.addEventListener('click', () => {
  const v = !viewer.getPinsVisible();
  viewer.setPinsVisible(v);
  btnPins.classList.toggle('is-on', v);
});
$('#btnFull').addEventListener('click', () => {
  const wrap = $('#viewerWrap');
  if (!document.fullscreenElement) wrap.requestFullscreen?.();
  else document.exitFullscreen?.();
});
$('#btnTour').addEventListener('click', toggleTour);
$('#heroTour').addEventListener('click', () => {
  $('#model').scrollIntoView({ behavior: 'smooth' });
  setTimeout(() => { if (!viewer.tourActive) toggleTour(); }, 700);
});

/* ── edit mode (move / scale / rotate zone cubes) ───────── */
const btnEdit = $('#btnEdit'), editBar = $('#editBar');
btnEdit.addEventListener('click', () => setEdit(!viewer.isEditMode()));

function setEdit(on) {
  if (on) {
    // editing only makes sense in zoning mode — switch to it
    $$('.mode-btn').forEach(b => b.classList.toggle('is-on', b.dataset.mode === 'zoning'));
    viewer.applyMode('zoning');
    viewer.setAutoRotate(false);
    btnRotate.classList.remove('is-on');
  }
  viewer.setEditMode(on);
  editBar.hidden = !on;
  btnEdit.classList.toggle('is-edit', on);
  $('#hintChip').hidden = on;
  if (on && selectedId) viewer.attachZone(selectedId);
}
$$('.btn-edit[data-gizmo]').forEach(b => {
  b.addEventListener('click', () => {
    $$('.btn-edit[data-gizmo]').forEach(x => x.classList.toggle('is-on', x === b));
    viewer.setGizmoMode(b.dataset.gizmo);
  });
});
$('#editReset').addEventListener('click', () => {
  if (confirm('ზონების პოზიციები დაუბრუნდეს საწყის მდგომარეობას?')) viewer.resetTransforms();
});
$('#editExport').addEventListener('click', () => {
  const json = JSON.stringify(viewer.exportLayout(), null, 2);
  navigator.clipboard?.writeText(json).catch(() => {});
  console.log('RACHA LAYOUT EXPORT:\n' + json);
  window.prompt('განლაგება დაკოპირდა. ჩასვი layout.js-ში LAYOUT-ად (ან გამომიგზავნე):', json);
});

/* ── guided tour ────────────────────────────────────────── */
const tourBar = $('#tourBar'), tourLabel = $('#tourLabel'), tourCount = $('#tourCount');
$('#tourStop').addEventListener('click', () => { if (viewer.tourActive) viewer.stopTour(); });

function toggleTour() {
  if (viewer.tourActive) { viewer.stopTour(); return; }
  if (viewer.isEditMode()) setEdit(false);
  viewer.startTour({
    onStop: ({ name, i, total, zone }) => {
      tourBar.hidden = false;
      $('#btnTour').classList.add('is-on');
      $('#hintChip').hidden = true;
      tourLabel.textContent = name;
      tourCount.textContent = `${i + 1} / ${total}`;
      if (zone) selectZone(zone.id, { focus: false, fromTour: true });
    },
    onEnd: () => {
      tourBar.hidden = true;
      $('#btnTour').classList.remove('is-on');
      $('#hintChip').hidden = false;
    },
  });
}

/* ── zone selection (shared across pins, list, cards, plan) ─ */
function selectZone(id, { focus = true, fromTour = false } = {}) {
  const z = getZone(id);
  if (!z) return;
  selectedId = id;

  if (focus && !viewer.tourActive) viewer.focusZone(z);
  if (viewer.isEditMode()) viewer.attachZone(id);

  const d = $('#zoneDetail');
  d.hidden = false;
  d.style.setProperty('--zc', z.color);
  $('#zdChip').textContent = z.n;
  $('#zdChip').style.setProperty('--zc', z.color);
  $('#zdName').textContent = z.name;
  $('#zdDesc').textContent = z.desc;
  $('#zdArea').textContent = fmtArea(z);
  $('#zdFloor').textContent = z.floor + ' სართული';
  $('#zdType').textContent = z.indoor ? 'შიდა სივრცე' : 'ღია სივრცე';
  $('#zdStatus').textContent = z.status;

  // sync highlight states everywhere
  viewer.highlightZoneBox(id);
  pinEls.forEach((el, key) => el.classList.toggle('is-selected', key === id));
  $$('.zone-list li').forEach(li => li.classList.toggle('is-selected', li.dataset.zone === id));
  $$('.zone-card').forEach(c => c.classList.toggle('is-selected', c.dataset.zone === id));
  $$('.alloc-seg').forEach(s => s.classList.toggle('is-selected', s.dataset.zone === id));
  $$('.plan-space-list li').forEach(li => li.classList.toggle('is-selected', li.dataset.zone === id));

  // if the selected space lives on a different floor, switch the plan tab
  if (z.floor !== currentFloor) showFloor(z.floor);

  const li = $(`.zone-list li[data-zone="${id}"]`);
  li && li.scrollIntoView({ block: 'nearest' });
}
$('#zdClear').addEventListener('click', clearSelection);
function clearSelection() {
  selectedId = null;
  $('#zoneDetail').hidden = true;
  viewer.highlightZoneBox(null);
  pinEls.forEach(el => el.classList.remove('is-selected'));
  $$('.zone-list li, .zone-card, .alloc-seg, .plan-space-list li').forEach(el => el.classList.remove('is-selected'));
}

/* ── zone list (in 3D panel) ────────────────────────────── */
const zoneList = $('#zoneList');
ZONES.forEach(z => {
  const li = document.createElement('li');
  li.dataset.zone = z.id;
  li.innerHTML = `<span class="dot" style="background:${z.color}"></span>
    <span class="zl-name">${z.n}. ${z.name}</span>
    <span class="zl-area">${fmtArea(z)}</span>`;
  li.addEventListener('click', () => selectZone(z.id, { focus: true }));
  zoneList.appendChild(li);
});

/* ── allocation bar + zone cards (section 03) ───────────── */
const allocBar = $('#allocBar');
const zoneCards = $('#zoneCards');
ZONES.forEach(z => {
  const seg = document.createElement('button');
  seg.className = 'alloc-seg';
  seg.dataset.zone = z.id;
  seg.style.background = z.color;
  seg.style.flex = z.area;
  seg.title = `${z.name} · ${fmtArea(z)}`;
  seg.innerHTML = `<span>${Math.round(z.area)} მ²</span>`;
  seg.addEventListener('click', () => goToModelAndSelect(z.id));
  allocBar.appendChild(seg);

  const card = document.createElement('article');
  card.className = 'zone-card';
  card.dataset.zone = z.id;
  card.style.setProperty('--zc', z.color);
  card.innerHTML = `<span class="zone-chip" style="--zc:${z.color}">${z.n}</span>
    <h3>${z.name}</h3>
    <div class="zc-area">${fmtArea(z)}</div>
    <p class="zc-desc">${z.category} · ${z.floor} სართული · ${z.indoor ? 'შიდა' : 'ღია'}</p>`;
  card.addEventListener('click', () => goToModelAndSelect(z.id));
  zoneCards.appendChild(card);
});

function goToModelAndSelect(id) {
  $('#model').scrollIntoView({ behavior: 'smooth' });
  setTimeout(() => selectZone(id, { focus: true }), 650);
}

/* ── floor plans (section 04) ───────────────────────────── */
const planTabs = $('#planTabs');
const planImg = $('#planImg'), planNote = $('#planNote');
const planSideTitle = $('#planSideTitle'), planSpaceList = $('#planSpaceList');
let currentFloor = FLOORS[0].id;

FLOORS.forEach(f => {
  const b = document.createElement('button');
  b.className = 'plan-tab';
  b.dataset.floor = f.id;
  b.textContent = f.label;
  b.addEventListener('click', () => showFloor(f.id));
  planTabs.appendChild(b);
});

function showFloor(floorId) {
  const f = FLOORS.find(x => x.id === floorId);
  if (!f) return;
  currentFloor = floorId;
  planImg.src = f.img;
  planImg.alt = f.label + ' — გეგმა';
  planNote.textContent = `${f.label} · ${f.note}`;
  planSideTitle.textContent = `${f.label} — ფართები`;
  $$('.plan-tab').forEach(t => t.classList.toggle('is-on', +t.dataset.floor === floorId));

  planSpaceList.innerHTML = '';
  zonesByFloor(floorId).forEach(z => {
    const li = document.createElement('li');
    li.dataset.zone = z.id;
    li.style.setProperty('--zc', z.color);
    li.classList.toggle('is-selected', z.id === selectedId);
    li.innerHTML = `<span class="sw" style="background:${z.planColor}"></span>
      <span class="ps-name">${z.n}. ${z.name}</span>
      <span class="ps-area">${fmtArea(z)}</span>`;
    li.addEventListener('click', () => goToModelAndSelect(z.id));
    planSpaceList.appendChild(li);
  });
}
showFloor(currentFloor);

/* ── gallery + plan lightbox ────────────────────────────── */
const lightbox = $('#lightbox'), lightboxImg = $('#lightboxImg');
function openLb(src) { lightboxImg.src = src; lightbox.hidden = false; }
$$('.g-item').forEach(fig => fig.addEventListener('click', () => openLb(fig.dataset.full)));
planImg.addEventListener('click', () => openLb(planImg.src));
const closeLb = () => { lightbox.hidden = true; lightboxImg.src = ''; };
$('#lightboxClose').addEventListener('click', closeLb);
lightbox.addEventListener('click', e => { if (e.target === lightbox) closeLb(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (!lightbox.hidden) closeLb();
    else if (viewer.tourActive) viewer.stopTour();
    else if (viewer.isEditMode()) setEdit(false);
  }
});

/* ── nav: burger + scroll spy ───────────────────────────── */
const nav = $('#siteNav');
$('#navBurger').addEventListener('click', () => nav.classList.toggle('is-open'));
$$('.nav-links a').forEach(a => a.addEventListener('click', () => nav.classList.remove('is-open')));

const sections = ['overview', 'model', 'spaces', 'plans', 'gallery'].map(id => document.getElementById(id));
const spy = new IntersectionObserver(entries => {
  entries.forEach(en => {
    if (en.isIntersecting) {
      $$('.nav-links a').forEach(a =>
        a.classList.toggle('is-active', a.getAttribute('href') === '#' + en.target.id));
    }
  });
}, { rootMargin: '-45% 0px -50% 0px' });
sections.forEach(s => s && spy.observe(s));
