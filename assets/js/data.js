/* ════════════════════════════════════════════════════════
   რაჭა ცენტრი · ფართების მონაცემები
   წყარო: სართულის გეგმები (-1 და -2 PDF).

   ფერები აღებულია PDF-ის ფართების ფერებიდან:
     planColor — ზუსტი PDF ფერი (3D კუბის შევსება + გეგმის სია)
     color     — გაშეშებული ვარიანტი (pin, ბარათი, დიაგრამა — კონტრასტისთვის)

   def:{a,b,h} — კუბის/პინის ნაგულისხმევი პოზიცია მოდელის bounding-box-ის
   ფრაქციებში (0…1). მომხმარებლის გადატანა/დაშტრიხვა ინახება localStorage-ში
   (იხ. getTransform / saveTransform ქვემოთ) და ენიჭება პრიორიტეტი.
   ════════════════════════════════════════════════════════ */

import { LAYOUT } from './layout.js';

const LS_KEY = 'racha-zone-transforms-v1';

export const ZONES = [
  /* ── -2 სართული · შიდა ფართი 463 მ² ──────────────────── */
  {
    id: 'sport-a', n: 1, floor: -2, color: '#e0a06a', planColor: '#fff2e5',
    name: 'მუნიციპალური საკონფერენციო სივრცე', category: 'მუნიციპალური',
    desc: 'საჯარო შეხვედრების, კონფერენციებისა და სათემო ღონისძიებების სივრცე.',
    area: 80.881, status: 'მუნიციპალური', indoor: true,
    def: { a: 0.12, b: 0.40, h: 0.5 },
  },
  {
    id: 'sport-b', n: 2, floor: -2, color: '#76c076', planColor: '#e5f7e5',
    name: 'სპორტული მაღაზია B', category: 'სპორტული მაღაზია',
    desc: 'სპორტული მაღაზიის გაგრძელება — დამატებითი სავაჭრო ფართი.',
    area: 90.649, status: 'სავაჭრო', indoor: true,
    def: { a: 0.30, b: 0.40, h: 0.5 },
  },
  {
    id: 'smallfood', n: 3, floor: -2, color: '#74aee0', planColor: '#f1f8ff',
    name: 'მცირე კვების ობიექტი', category: 'მცირე კვების ობიექტი',
    desc: 'სტრიტ-ფუდის და მცირე კვების კუთხეები დამწყები მეწარმეებისთვის.',
    area: 57.920, status: 'გასაქირავებელი', indoor: true,
    def: { a: 0.46, b: 0.40, h: 0.5 },
  },
  {
    id: 'winebar', n: 4, floor: -2, color: '#cc7d76', planColor: '#e9c3c0',
    name: 'ღვინის ბარი', category: 'ღვინის ბარი',
    desc: 'რაჭული ღვინის ბარი დეგუსტაციით.',
    area: 71.935, status: 'გასაქირავებელი', indoor: true,
    def: { a: 0.60, b: 0.42, h: 0.5 },
  },
  {
    id: 'restaurant', n: 5, floor: -2, color: '#7e7ee6', planColor: '#d5d5ff',
    name: 'რესტორნის სივრცე', category: 'რესტორანი',
    desc: 'მთავარი რესტორანი — შენობის საზოგადოებრივი ბირთვი.',
    area: 158.202, status: 'გასაქირავებელი', indoor: true,
    def: { a: 0.80, b: 0.48, h: 0.5 },
  },

  /* ── -1 სართული · შიდა ფართი 170 მ² + ტერასა 370 მ² ──── */
  {
    id: 'restaurant-zone', n: 6, floor: -1, color: '#8a8ae0', planColor: '#eaeaff',
    name: 'რესტორანი · მცირე ზონა', category: 'რესტორანი',
    desc: 'რესტორნის მცირე ზონა -1 სართულზე, ტერასასთან კავშირით.',
    area: 50.089, status: 'გასაქირავებელი', indoor: true,
    def: { a: 0.30, b: 0.66, h: 0.66 },
  },
  {
    id: 'entertainment', n: 7, floor: -1, color: '#5fb3a4', planColor: '#cfeae5',
    name: 'გასართობი სივრცე', category: 'გასართობი ცენტრი',
    desc: 'გასართობი ცენტრი, საბილიარდო და სამაგიდო თამაშები.',
    area: 119.469, status: 'გასაქირავებელი', indoor: true,
    def: { a: 0.55, b: 0.66, h: 0.66 },
  },
  {
    id: 'terrace', n: 8, floor: -1, color: '#9a9a9a', planColor: '#eaeaea',
    name: 'ტერასა', category: 'ღია ტერასა',
    desc: 'ღია ტერასა მდინარის ხედით — გარე კვების სივრცე.',
    area: 377.315, status: 'საზოგადოებრივი', indoor: false,
    def: { a: 0.50, b: 0.80, h: 0.62 },
  },
];

/* ფართების ჯამები */
export const TOTAL_INDOOR = +ZONES.filter(z => z.indoor).reduce((s, z) => s + z.area, 0).toFixed(1); // ≈633
export const TOTAL_AREA = +ZONES.reduce((s, z) => s + z.area, 0).toFixed(1);                          // ≈1006
export const FLOORS = [
  { id: -2, label: '-2 სართული', img: 'assets/img/plan-floor-2.png', note: 'შიდა ფართი — 463 მ²' },
  { id: -1, label: '-1 სართული', img: 'assets/img/plan-floor-1.png', note: 'შიდა ფართი — 170 მ² · ტერასა — 370 მ²' },
];

export function getZone(id) { return ZONES.find(z => z.id === id) || null; }
export function zonesByFloor(floor) { return ZONES.filter(z => z.floor === floor); }
export function fmtArea(z) { return z.area.toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' მ²'; }

/* ── transform persistence (pos / scale / rot per zone) ─── */
let store = {};
try { store = JSON.parse(localStorage.getItem(LS_KEY) || '{}'); } catch { store = {}; }

/* precedence: user's local edits > committed layout > computed default */
export function getTransform(id) { return store[id] || LAYOUT[id] || null; }
export function saveTransform(id, t) {
  store[id] = t;
  try { localStorage.setItem(LS_KEY, JSON.stringify(store)); } catch { /* private mode */ }
}
export function clearTransforms() {
  store = {};
  try { localStorage.removeItem(LS_KEY); } catch { /* */ }
}
export function hasSavedTransforms() { return Object.keys(store).length > 0; }
