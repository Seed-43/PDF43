// Seed43 Properties: the options of a selected Seed43 item (member, section,
// bolt group, bracing line, smart stamp) in a drawer that slides out from the
// right edge of the page view, opened and closed with its "Properties" tab.
// The forms are Property / Value tables (formulier.js). It needs nothing new
// from the app: the forms still come through api.registerPropertyPanel, and
// the app's panel shows a one-line note where the form used to be.
//
// The ribbon button switches the drawer off again: the forms then show in the
// app's Properties panel as before.
//
// Placement (the ⋮ menu in the drawer's bar, remembered on this PC):
//   right / left   a drawer that slides out from that edge, opened with its tab;
//                  with Auto-hide it folds away when the pointer leaves it and
//                  opens on hovering the tab or selecting a Seed43 item
//   float          a window to drag anywhere by its bar and resize at a corner
//   dock-right / dock-left   beside the page like the app's own panels: the
//                  page view makes room for it
//   panel          Seed43 properties in the app's Properties panel; the drawer
//                  keeps Elements, Stamps and Collab

import { vernieuwElementen } from './vernieuw.js';
import { notitiesAan, zetNotities } from './notities.js';
import { stijl as formStijl } from './formulier.js';

const AAN = 'seed43.eigenschappenVenster';
const OPEN = 'seed43.eigenschappenOpen';
const STIJL_ID = 'seed43-lade-stijl';
const BREEDTE = 380;
const PLAATS = 'seed43.drawerPlace';
const AUTO = 'seed43.drawerAutoHide';
const ZWEEF = 'seed43.drawerFloat';
const PLAATSEN = {
  right: 'Right edge (slides out)', left: 'Left edge (slides out)', float: 'Floating window',
  'dock-right': 'Docked right', 'dock-left': 'Docked left', panel: "In the app's Properties panel",
};
const TANDWIEL = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="display:block"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
const lees = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const schrijf = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const plek = () => (PLAATSEN[lees(PLAATS, 'right')] ? lees(PLAATS, 'right') : 'right');
const autoVerberg = () => lees(AUTO, '0') === '1' && ['right', 'left', 'dock-right', 'dock-left'].includes(plek());
const gedockt = () => plek().startsWith('dock');
/** Seed43 properties go to the app's own panel (drawer off, or placed there). */
const inAppPaneel = () => !vensterAan();

const CSS = `
.s43d-lade{--bg:var(--theme-surface,#fff);--rand:var(--theme-border,#c8ccd1);--tx:var(--theme-text,#1f2328);--acc:var(--theme-accent,#0078d7);
  position:fixed;z-index:930;width:${BREEDTE}px;display:flex;flex-direction:column;background:var(--bg);color:var(--tx);
  border:1px solid var(--rand);border-radius:8px 0 0 8px;box-shadow:-6px 0 20px rgba(0,0,0,.25);
  transition:transform .2s ease,opacity .2s ease;font:13px/1.35 system-ui,Segoe UI,sans-serif;overflow:hidden;}
.s43d-lade[data-dicht]{transform:translateX(40px);opacity:0;pointer-events:none;box-shadow:none;}
.s43d-balk{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--rand);flex:none;}
.s43d-tabje{padding:4px 12px;border:1px solid transparent;border-radius:6px;background:none;color:inherit;font:inherit;font-weight:600;cursor:pointer;opacity:.75;}
.s43d-tabje:hover{opacity:1;background:color-mix(in srgb,var(--tx) 8%,transparent);}
.s43d-tabje[data-aan]{opacity:1;border-color:var(--acc);background:color-mix(in srgb,var(--acc) 15%,transparent);}
.s43d-kies{flex:1;min-height:0;display:flex;flex-direction:column;}
.s43d-extra{flex:1;min-height:0;overflow:auto;--hover:color-mix(in srgb,var(--tx) 8%,transparent);}
.s43d-lade [hidden]{display:none !important;}
.s43d-balk span{flex:1;}
.s43d-x{border:0;background:none;color:inherit;cursor:pointer;font-size:18px;line-height:1;padding:2px 6px;border-radius:4px;}
.s43d-x:hover{background:color-mix(in srgb,var(--tx) 10%,transparent);}
.s43d-lijf{flex:1;min-height:0;overflow:auto;}
.s43d-leeg{padding:16px;color:var(--theme-text-secondary,#666);}
.s43d-tab{position:fixed;z-index:931;display:flex;align-items:center;justify-content:center;padding:14px 7px;border:1px solid var(--theme-border,#c8ccd1);border-right:0;
  border-radius:8px 0 0 8px;background:var(--theme-surface,#fff);color:var(--theme-text,#1f2328);font:600 13px system-ui,Segoe UI,sans-serif;
  cursor:pointer;box-shadow:-3px 0 10px rgba(0,0,0,.18);transition:left .2s ease;}
/* The text turns, not the button: WebKitGTK (the Linux app) ignores writing-mode on buttons. */
.s43d-tab>span{display:block;-webkit-writing-mode:vertical-rl;writing-mode:vertical-rl;}
.s43d-tab[hidden]{display:none !important;}
.s43d-tab[data-wijs]{animation:s43d-wijs 1s ease-in-out 3;}
@keyframes s43d-wijs{0%,100%{box-shadow:-3px 0 10px rgba(0,0,0,.18);}50%{box-shadow:-3px 0 0 4px var(--theme-accent,#0078d7);}}
.s43d-tab:hover,.s43d-tab[data-open]{border-color:var(--theme-accent,#0078d7);color:var(--theme-accent,#0078d7);}
.s43d-lade[data-plek="left"]{border-radius:0 8px 8px 0;box-shadow:6px 0 20px rgba(0,0,0,.25);}
.s43d-lade[data-plek="left"][data-dicht]{transform:translateX(-40px);}
.s43d-tab[data-plek="left"]{border-right:1px solid var(--theme-border,#c8ccd1);border-left:0;border-radius:0 8px 8px 0;box-shadow:3px 0 10px rgba(0,0,0,.18);}
.s43d-lade[data-plek="float"]{border-radius:8px;box-shadow:0 8px 28px rgba(0,0,0,.35);resize:both;min-width:260px;min-height:180px;}
.s43d-lade[data-plek="float"] .s43d-balk{cursor:move;}
.s43d-lade[data-plek="float"][data-dicht]{transform:scale(.97);}
.s43d-lade[data-plek^="dock"]{border-radius:0;box-shadow:none;transition:none;}
.s43d-lade[data-plek="window"]{position:static;border:1px solid var(--rand);border-radius:0;box-shadow:none;transition:none;resize:none;box-sizing:border-box;}
.s43d-lade[data-plek="window"] .s43d-balk{cursor:move;}
.s43d-lade[data-plek="panel"]{position:relative;width:auto;border:0;border-radius:0;box-shadow:none;transition:none;z-index:auto;}
.s43d-lade[data-plek="panel"] .s43d-sluit{display:none;}
.s43d-sectie>.property-section-content{padding:0;}
/* Narrow (in the app's panel, a small window): the tabs wrap instead of running off the edge. */
.s43d-balk{flex-wrap:wrap;row-gap:4px;}
.s43d-lade[data-plek="panel"] .s43d-balk{gap:4px;padding:6px 8px;}
.s43d-lade[data-plek="panel"] .s43d-tabje{padding:3px 7px;}
.s43d-balk .s43d-knoppen{display:flex;align-items:center;gap:2px;margin-left:auto;flex:none;}
.s43d-tabje{padding:4px 8px;}
.s43d-balk{gap:4px;padding:10px 8px;}
.s43d-balk .s43d-x{padding:2px 5px;}
.s43d-menu{position:fixed;z-index:940;min-width:230px;padding:4px;border:1px solid var(--theme-border,#c8ccd1);border-radius:6px;
  background:var(--theme-surface,#fff);color:var(--theme-text,#1f2328);box-shadow:0 6px 20px rgba(0,0,0,.3);font:13px system-ui,Segoe UI,sans-serif;}
.s43d-menu button,.s43d-menu label{display:flex;align-items:center;gap:8px;width:100%;padding:6px 10px;border:0;border-radius:4px;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer;}
.s43d-menu button:hover,.s43d-menu label:hover{background:color-mix(in srgb,var(--theme-text,#1f2328) 8%,transparent);}
.s43d-menu button::before{content:'';width:12px;}
.s43d-menu button[data-aan]::before{content:'✓';}
.s43d-menu hr{border:0;border-top:1px solid var(--theme-border,#c8ccd1);margin:4px 2px;}
.s43d-menu label[data-uit]{opacity:.45;pointer-events:none;}
`;

export function vensterAan() {
  try { return localStorage.getItem(AAN) !== '0'; } catch { return true; }
}
function isOpen() {
  try { return localStorage.getItem(OPEN) === '1'; } catch { return false; }
}

let lade = null;   // { el, lijf, kies, extra, tab, tabjes }
// Tabs other modules fill: 'stempels' (stamps/index.js) and 'collab'
// (collab/index.js). Each is { bouw() -> element, ververs() }, or null (hidden).
const EXTRA = ['stempels', 'collab'];
const extraTabs = { stempels: null, collab: null };
// Which of those tabs the ribbon has switched on (the Smart Stamps and Collab
// buttons). Remembered on this PC; both on until switched off.
const TABS_AAN = 'seed43.drawerTabs';
function tabAan(id) {
  try { return (JSON.parse(localStorage.getItem(TABS_AAN) || '{}') || {})[id] !== false; } catch { return true; }
}
let api0 = null;   // the extension API, for the Elements tab

// The drawer and its tab are fixed over the right edge of the page view, but
// are not inside it: the page view never sees their clicks, scrolling or
// typing (inside it, scrolling the drawer scrolled the sheet and keys typed in
// a field reached the app's shortcuts).
function houder() {
  return document.body;
}

function paginaVak() {
  const r = document.querySelector('.main-view')?.getBoundingClientRect();
  if (r && r.width > 0 && r.height > 0) return r;
  return { top: 120, height: window.innerHeight - 120, left: 0, right: window.innerWidth, width: window.innerWidth };
}

// Docked: the page view gives up room on that side (a margin it keeps until
// the placement changes or the drawer goes).
function zetDockRuimte() {
  const mv = document.querySelector('.main-view');
  if (!mv) return;
  const p = lade ? plek() : null;
  // With Auto-hide the dock folds away: the page gets its width back.
  const weg = !!lade && autoVerberg() && lade.el.hasAttribute('data-dicht');
  mv.style.marginRight = p === 'dock-right' && !weg ? `${BREEDTE}px` : '';
  mv.style.marginLeft = p === 'dock-left' && !weg ? `${BREEDTE}px` : '';
}

// In the app's Properties panel: the whole drawer as the panel's last section
// ("Seed43 Properties", folding like Document and Metadata). The app redraws
// its panel (opened, folded, another document), so the section is put back
// whenever it goes missing; with the panel closed the drawer waits outside.
const SECTIE_DICHT = 'seed43.panelSectionCollapsed';
let sectie = null;
let sectieWaker = null;
function maakSectie() {
  if (sectie) return sectie;
  const s = document.createElement('div');
  s.className = 'property-section s43d-sectie';
  s.innerHTML = '<div class="property-section-header" tabindex="0" title="Seed43 Properties: the selected Seed43 item, Elements, Stamps and Collab">Seed43 Properties <span class="collapse-arrow">&#9660;</span></div><div class="property-section-content"></div>';
  const kop = s.firstChild;
  const zet = (dicht) => { s.classList.toggle('collapsed', dicht); schrijf(SECTIE_DICHT, dicht ? '1' : '0'); };
  zet(lees(SECTIE_DICHT, '0') === '1');
  kop.addEventListener('click', () => zet(!s.classList.contains('collapsed')));
  kop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); zet(!s.classList.contains('collapsed')); } });
  sectie = s;
  return s;
}
function hangInPaneel() {
  if (!lade || buiten) return;
  if (plek() !== 'panel') {
    if (lade.el.parentElement !== houder()) houder().appendChild(lade.el);
    sectie?.remove();
    return;
  }
  const paneel = document.getElementById('properties-panel');
  if (!paneel) {
    // The app's panel is closed: the Seed43 section goes with it (nothing at
    // the edge) and comes back when the panel opens.
    if (lade.el.parentElement !== houder()) houder().appendChild(lade.el);
    sectie?.remove();
    lade.el.setAttribute('data-dicht', '');
    lade.tab.hidden = true;
    return;
  }
  const s = maakSectie();
  if (s.parentElement !== paneel || paneel.lastElementChild !== s) paneel.appendChild(s);
  const inhoud = s.querySelector('.property-section-content');
  if (lade.el.parentElement !== inhoud) inhoud.appendChild(lade.el);
}
function volgPaneel(aan) {
  sectieWaker?.disconnect();
  sectieWaker = null;
  if (!aan || typeof MutationObserver === 'undefined') return;
  let klok = null;
  sectieWaker = new MutationObserver(() => {
    if (klok) return;
    klok = requestAnimationFrame(() => { klok = null; hangInPaneel(); plaats(); });
  });
  sectieWaker.observe(document.body, { childList: true, subtree: true });
}

function plaats() {
  if (!lade) return;
  const p = plek();
  if (buiten) {
    // In its own window: fills it; no tab. (Inline sizes from the other
    // layouts would beat the stylesheet, so they are set here.)
    lade.el.dataset.plek = 'window';
    Object.assign(lade.el.style, { left: '0', top: '0', width: '100%', height: '100vh' });
    lade.tab.hidden = true;
    return;
  }
  const ingebed = p === 'panel' && lade.el.parentElement?.classList.contains('property-section-content');
  if (p === 'panel' && !ingebed) {
    // Placed in the app's panel, which is closed: nothing shows.
    lade.el.dataset.plek = 'right';
    lade.el.setAttribute('data-dicht', '');
    lade.tab.hidden = true;
    return;
  }
  lade.el.dataset.plek = ingebed ? 'panel' : p === 'panel' ? 'right' : p;
  lade.tab.dataset.plek = p === 'left' ? 'left' : 'right';
  if (ingebed) {
    // A block in the panel: its own width, a fixed height, no tab.
    for (const k of ['left', 'top', 'width']) lade.el.style[k] = '';
    lade.el.style.height = 'min(560px, 70vh)';
    lade.tab.hidden = true;
    lade.el.removeAttribute('data-dicht');
    return;
  }
  const v = paginaVak();
  const open = !lade.el.hasAttribute('data-dicht');
  const tw = lade.tab.offsetWidth || 32;
  const th = lade.tab.offsetHeight || 140;
  lade.tab.style.top = `${v.top + Math.max(20, v.height / 2 - th / 2)}px`;
  if (p === 'float' && !binnenZweef) {
    // Floating, window closed: folded away; its tab on the right edge brings it back.
    lade.el.setAttribute('data-dicht', '');
    lade.tab.hidden = false;
    lade.tab.style.left = `${v.right - tw}px`;
    return;
  }
  if (p === 'float') {
    // Inside the app (no separate window here): where it was left, kept on screen.
    let z = {};
    try { z = JSON.parse(lees(ZWEEF, '{}')) || {}; } catch {}
    const w = Math.max(260, Math.min(z.w || BREEDTE, innerWidth - 20)), h = Math.max(180, Math.min(z.h || v.height - 16, innerHeight - 20));
    const x = Math.max(0, Math.min(z.x ?? v.right - w - 20, innerWidth - w)), y = Math.max(0, Math.min(z.y ?? v.top + 8, innerHeight - 60));
    Object.assign(lade.el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    lade.tab.hidden = open;
    lade.tab.style.left = `${v.right - tw}px`;
    return;
  }
  if (p.startsWith('dock')) {
    // Beside the page view, full height. Always open, unless Auto-hide folds it
    // away: then its tab on that edge opens it.
    const links = p === 'dock-left';
    const weg = autoVerberg() && lade.el.hasAttribute('data-dicht');
    Object.assign(lade.el.style, { top: `${v.top}px`, height: `${v.height}px`, width: `${BREEDTE}px`, left: `${links ? v.left - (weg ? 0 : BREEDTE) : v.right}px` });
    lade.tab.dataset.plek = links ? 'left' : 'right';
    lade.tab.hidden = !weg;
    lade.tab.style.left = links ? `${v.left}px` : `${v.right - tw}px`;
    return;
  }
  lade.tab.hidden = false;
  const b = Math.max(240, Math.min(BREEDTE, v.width - 60));
  const links = p === 'left';
  Object.assign(lade.el.style, { top: `${v.top + 8}px`, height: `${Math.max(160, v.height - 16)}px`, left: `${links ? v.left : v.right - b}px`, width: `${b}px` });
  lade.tab.style.left = links ? `${v.left + (open ? b : 0)}px` : `${v.right - tw - (open ? b : 0)}px`;
}

/** The placement menu (⋮ in the drawer's bar). */
function plaatsMenu(knop) {
  const doc = knop.ownerDocument, vw = doc.defaultView;
  doc.querySelector('.s43d-menu')?.remove();
  const m = doc.createElement('div');
  m.className = 's43d-menu';
  for (const [k, t] of Object.entries(PLAATSEN)) {
    const b = document.createElement('button');
    b.textContent = t;
    b.toggleAttribute('data-aan', plek() === k);
    b.addEventListener('click', () => { m.remove(); zetPlek(k); });
    m.appendChild(b);
  }
  m.appendChild(document.createElement('hr'));
  const l = document.createElement('label');
  const c = document.createElement('input');
  c.type = 'checkbox';
  c.checked = lees(AUTO, '0') === '1';
  c.addEventListener('change', () => {
    schrijf(AUTO, c.checked ? '1' : '0');
    m.remove();
    if (!lade) return;
    // Off while docked: it stays open; on: it folds when you move away.
    if (!c.checked && gedockt()) zetOpen(true);
    zetDockRuimte();
    plaats();
  });
  l.append(c, 'Auto-hide (edges and docked)');
  l.title = 'Folds away when the pointer leaves it. Click its tab to open it; selecting a Seed43 item opens it too';
  if (!['right', 'left', 'dock-right', 'dock-left'].includes(plek())) l.dataset.uit = '1';
  m.appendChild(l);
  // Names as notes in saved PDFs: other viewers pop the note up on a click.
  const nl = document.createElement('label');
  const nc = document.createElement('input');
  nc.type = 'checkbox';
  nc.checked = notitiesAan();
  nc.addEventListener('change', () => { zetNotities(nc.checked); m.remove(); });
  nl.append(nc, 'Names as notes in saved PDFs');
  nl.title = 'On: saved and printed PDFs carry each element\'s and stamp\'s name (310UB40.4) as a note, which Acrobat, Bluebeam and browsers show when it is clicked. Off: the name is left out of saved and printed PDFs; it stays on the element in Open PDF Studio.';
  m.appendChild(nl);
  // Elements nobody changed keep the bytes the file had; this makes the next save write them all afresh.
  const vl = document.createElement('label');
  vl.style.cursor = 'pointer';
  vl.textContent = 'Refresh elements for saving';
  vl.title = 'Open PDF Studio keeps untouched elements exactly as the file had them, so notes saved earlier and tags cut off in other viewers stay. This touches every element once so the next save rewrites them (notes per the option above, tags inside the picture).';
  vl.addEventListener('click', async () => {
    vl.textContent = 'Refreshing...';
    try { const k = await vernieuwElementen(api0); vl.textContent = `Refreshed ${k}: now save the PDF`; } catch (e) { vl.textContent = 'Could not refresh'; console.warn('[seed43] refresh:', e); }
  });
  m.appendChild(vl);
  if (lees(FOUT, '')) {
    const n = doc.createElement('div');
    n.style.cssText = 'padding:4px 10px;font-size:11px;opacity:.65;max-width:240px;';
    n.textContent = `A separate window could not be opened (${lees(FOUT, '')}), so Floating stays inside the app.`;
    m.appendChild(n);
  }
  for (const soort of ['mousedown', 'pointerdown', 'click', 'keydown', 'wheel']) m.addEventListener(soort, (e) => e.stopPropagation());
  doc.body.appendChild(m);
  const r = knop.getBoundingClientRect();
  m.style.top = `${r.bottom + 4}px`;
  m.style.left = `${Math.max(4, Math.min(r.right - m.offsetWidth, vw.innerWidth - m.offsetWidth - 4))}px`;
  const weg = (e) => {
    if (m.contains(e.target) || e.target === knop) return;
    m.remove();
    doc.removeEventListener('pointerdown', weg, true);
  };
  setTimeout(() => doc.addEventListener('pointerdown', weg, true), 0);
}

let wisselHook = null;
/** `fn()` runs when the placement moves the properties into or out of the app's panel. */
export function bijPlaatsWissel(fn) { wisselHook = fn; }

function zetPlek(k) {
  const was = plek();
  schrijf(PLAATS, k);
  if (buiten) sluitBuiten();
  binnenZweef = false;
  if (k === 'float') schrijf(FOUT, '');   // try again
  zetDockRuimte();
  hangInPaneel();
  volgPaneel(k === 'panel');
  if (k.startsWith('dock') || k === 'float') zetOpen(true);
  plaats();
  if ((was === 'panel') !== (k === 'panel')) { try { wisselHook?.(); } catch {} }
}

// Auto-hide: is the pointer over the drawer or its tab?
let doorSelectie = false;   // opened by selecting an item (not by its tab)
let overLade = false;
let dichtKlok = null;
function bijPointer(over) {
  overLade = over;
  clearTimeout(dichtKlok);
  if (!autoVerberg() || !lade || over) return;
  dichtKlok = setTimeout(() => {
    // Not while typing in it or with one of its menus open.
    if (overLade || lade?.el.contains(lade.el.ownerDocument.activeElement) || document.querySelector('.s43d-menu, .link-doel-keuze')) return;
    zetOpen(false);
  }, 700);
}

// ── Floating: a window of its own ──────────────────────────────────────
//
// The live drawer moves into a separate OS window (Chromium's Document
// Picture-in-Picture window, else a popup), so it can be dragged out of the
// app, onto another screen. It is the same JS and the same elements, so every
// form keeps working; the styles are copied across. Opening one needs a click
// (browser rule); where neither kind of window can be made, the floating
// layout stays inside the app as before.
const FOUT = 'seed43.drawerWindowFailed';
let buiten = null;            // { win, waker }
let binnenZweef = false;      // no separate window here: float inside the app

function kopieerStijl(win) {
  const d = win.document;
  if (!d.head) d.documentElement.appendChild(d.createElement('head'));
  if (!d.body) d.documentElement.appendChild(d.createElement('body'));
  // Relative stylesheet links must resolve as they do in the app.
  const basis = d.createElement('base');
  basis.href = document.baseURI;
  d.head.prepend(basis);
  for (const a of document.documentElement.attributes) d.documentElement.setAttribute(a.name, a.value);
  for (const a of document.body.attributes) d.body.setAttribute(a.name, a.value);
  d.body.style.cssText += ';margin:0;overflow:hidden;';
  const kopie = (n) => {
    if (n.nodeType !== 1) return;
    if (n.tagName === 'STYLE' || (n.tagName === 'LINK' && /stylesheet/i.test(n.rel))) d.head.appendChild(n.cloneNode(true));
  };
  for (const n of document.head.querySelectorAll('style, link[rel~="stylesheet"]')) kopie(n);
  // Styles the app or Seed43 add later (a tab built for the first time).
  const waker = new MutationObserver((lijst) => { for (const m of lijst) m.addedNodes.forEach(kopie); });
  waker.observe(document.head, { childList: true });
  return waker;
}

/** Open the separate window; resolves whether it worked. Call from a click. */
async function openBuiten() {
  if (buiten && !buiten.win.closed) return true;
  const actief = navigator.userActivation ? navigator.userActivation.isActive : true;
  let z = {};
  try { z = JSON.parse(lees(ZWEEF, '{}')) || {}; } catch {}
  const w = Math.max(300, Math.min(z.w || BREEDTE, 1400)), h = Math.max(320, Math.min(z.h || 640, 1400));
  let win = null;
  const redenen = [];
  try {
    if (window.documentPictureInPicture?.requestWindow) win = await window.documentPictureInPicture.requestWindow({ width: w, height: h });
    else redenen.push('picture-in-picture windows are not available');
  } catch (e) { redenen.push(`picture-in-picture: ${e?.name || ''} ${e?.message || e}`.trim()); console.warn('[seed43] separate window (picture-in-picture):', e?.message || e); }
  if (!win && actief) {
    try {
      const pop = window.open('', 'seed43-properties', `popup=yes,width=${w},height=${h}`);
      if (!pop) redenen.push('the pop-up window was blocked');
      if (pop && pop.document) {
        pop.document.open();
        pop.document.write('<!doctype html><html><head><meta charset="utf-8"><title>Seed43 Properties</title></head><body></body></html>');
        pop.document.close();
        win = pop;
      }
    } catch (e) { redenen.push(`pop-up: ${e?.message || e}`); console.warn('[seed43] separate window (popup):', e?.message || e); }
  } else if (!win) redenen.push('no click to open it from');
  if (!win || !lade) {
    // Not from a click: stay closed. From a click: float inside the app instead.
    if (actief) { binnenZweef = true; schrijf(FOUT, redenen.join('; ') || 'unknown'); zetOpen(true); }
    return false;
  }
  const waker = kopieerStijl(win);
  buiten = { win, waker, tw: null };
  try { win.document.title = 'Seed43 Properties'; } catch {}
  // The app's own handle on the window: to drag it by the drawer's bar and to
  // close it for real (a script's window.close() leaves the empty window).
  try {
    const W = window.__TAURI__?.webviewWindow?.WebviewWindow;
    W?.getByLabel('extensie-venster').then((t) => { if (buiten && buiten.win === win) buiten.tw = t; }).catch(() => {});
  } catch {}
  win.document.body.appendChild(lade.el);
  lade.el.removeAttribute('data-dicht');
  lade.tab.toggleAttribute('data-open', true);
  win.addEventListener('pagehide', () => sluitBuiten(false), { once: true });
  let klok = null;
  win.addEventListener('resize', () => {
    clearTimeout(klok);
    klok = setTimeout(() => {
      if (!buiten) return;
      let q = {};
      try { q = JSON.parse(lees(ZWEEF, '{}')) || {}; } catch {}
      schrijf(ZWEEF, JSON.stringify({ ...q, w: Math.round(win.innerWidth), h: Math.round(win.innerHeight) }));
    }, 300);
  });
  plaats();
  setTimeout(meldGids, 0);
  return true;
}

/** The separate window closed (or is being closed): the drawer comes home, folded away. */
function sluitBuiten(sluit = true) {
  const b = buiten;
  if (!b) return;
  buiten = null;
  b.waker.disconnect();
  if (lade) {
    houder().appendChild(lade.el);
    lade.el.setAttribute('data-dicht', '');
    lade.tab.toggleAttribute('data-open', false);
  }
  schrijf(OPEN, '0');
  if (sluit) {
    try { b.win.close(); } catch {}
    // The window itself: closed through the app (it also goes if the page was).
    try { b.tw?.close(); } catch {}
    try {
      window.__TAURI__?.webviewWindow?.WebviewWindow?.getByLabel('extensie-venster')
        .then((t) => t?.close()).catch(() => {});
    } catch {}
  }
  plaats();
}

function zetOpen(open) {
  // Docked: always open (unless Auto-hide).
  if (!open && gedockt() && !autoVerberg()) return;
  if (!open) doorSelectie = false;
  // Floating in a window of its own: opening needs a click, closing closes it.
  if (lade && plek() === 'float' && !binnenZweef) {
    schrijf(OPEN, open ? '1' : '0');
    if (open) { if (!buiten) openBuiten(); } else if (buiten) sluitBuiten();
    else { lade.el.setAttribute('data-dicht', ''); plaats(); }
    return;
  }
  try { localStorage.setItem(OPEN, open ? '1' : '0'); } catch {}
  if (!lade) return;
  lade.el.toggleAttribute('data-dicht', !open);
  lade.tab.toggleAttribute('data-open', open);
  zetDockRuimte();
  plaats();
  if (open) setTimeout(meldGids, 0);
}

function maakLade() {
  if (lade) return lade;
  // Left over from an earlier Seed43 in this session (a reinstall does not
  // restart the page): the drawer, and the floating Properties window of 0.6.1.
  for (const n of document.querySelectorAll('.s43d-lade, .s43d-tab')) n.remove();
  for (const n of document.querySelectorAll('.s43v')) {
    if (n.querySelector('.s43v-kop span')?.textContent === 'Seed43 Properties') n.remove();
  }
  formStijl();
  // Always rewrite: after a reinstall the page still holds the old sheet.
  let s = document.getElementById(STIJL_ID);
  if (!s) { s = document.createElement('style'); s.id = STIJL_ID; document.head.appendChild(s); }
  if (s.textContent !== CSS) s.textContent = CSS;
  const el = document.createElement('div');
  el.className = 's43d-lade';
  el.innerHTML = '<div class="s43d-balk"><button class="s43d-tabje" data-tab="eigenschappen" title="Seed43 Properties">Properties</button>'
    + '<button class="s43d-tabje" data-tab="elementen">Elements</button>'
    + '<button class="s43d-tabje" data-tab="stempels" title="Smart Stamps">Stamps</button>'
    + '<button class="s43d-tabje" data-tab="collab" title="Seed43 Collab: share a PDF and mark it up together">Collab</button>'
    + `<span class="s43d-knoppen"><button class="s43d-x s43d-menuknop" title="Placement: edge, floating, docked or in the app's Properties panel; auto-hide">${TANDWIEL}</button>`
    + '<button class="s43d-x s43d-sluit" title="Close">×</button></span></div>'
    + '<div class="s43d-lijf"></div><div class="s43d-kies" hidden></div><div class="s43d-extra" data-voor="stempels" hidden></div><div class="s43d-extra" data-voor="collab" hidden></div>';
  const lijf = el.querySelector('.s43d-lijf');
  const kies = el.querySelector('.s43d-kies');
  const extra = Object.fromEntries(EXTRA.map((id) => [id, { vak: el.querySelector(`.s43d-extra[data-voor="${id}"]`), el: null }]));
  const tabjes = [...el.querySelectorAll('.s43d-tabje')];
  for (const t of tabjes) t.addEventListener('click', () => zetTab(t.dataset.tab, true));
  const tab = document.createElement('button');
  tab.className = 's43d-tab';
  tab.innerHTML = '<span>Seed43 Properties</span>';
  tab.title = 'Seed43 Properties and Elements: the options of the selected Seed43 item, or find and place an element';
  tab.addEventListener('click', () => { zetOpen(el.hasAttribute('data-dicht')); doorSelectie = false; });
  el.querySelector('.s43d-sluit').addEventListener('click', () => zetOpen(false));
  const menuKnop = el.querySelector('.s43d-menuknop');
  menuKnop.addEventListener('click', () => plaatsMenu(menuKnop));
  // Auto-hide: the tab is clicked to open it; leaving the drawer folds it away.
  tab.addEventListener('mouseenter', () => bijPointer(true));
  tab.addEventListener('mouseleave', () => bijPointer(false));
  el.addEventListener('mouseenter', () => bijPointer(true));
  el.addEventListener('mouseleave', () => bijPointer(false));
  // Floating: drag by the bar (not its buttons); a corner drag sets the size.
  const balk = el.querySelector('.s43d-balk');
  const bewaarZweef = () => {
    const q = el.getBoundingClientRect();
    if (q.width > 0) schrijf(ZWEEF, JSON.stringify({ x: Math.round(q.left), y: Math.round(q.top), w: Math.round(q.width), h: Math.round(q.height) }));
  };
  balk.addEventListener('pointerdown', (e) => {
    if (buiten) {
      // In its own window: the app moves the window itself.
      if (e.button === 0 && !e.target.closest('button')) { try { buiten.tw?.startDragging(); } catch {} }
      return;
    }
    if (plek() !== 'float' || e.button !== 0 || e.target.closest('button')) return;
    const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    balk.setPointerCapture(e.pointerId);
    const beweeg = (ev) => {
      // Inside the app window: never dragged past its edge.
      el.style.left = `${Math.max(0, Math.min(ev.clientX - dx, innerWidth - el.offsetWidth))}px`;
      el.style.top = `${Math.max(0, Math.min(ev.clientY - dy, innerHeight - 60))}px`;
    };
    balk.addEventListener('pointermove', beweeg);
    balk.addEventListener('pointerup', () => { balk.removeEventListener('pointermove', beweeg); bewaarZweef(); plaats(); }, { once: true });
  });
  if (typeof ResizeObserver !== 'undefined') {
    let klok = null;
    new ResizeObserver(() => {
      if (plek() !== 'float' || el.hasAttribute('data-dicht')) return;
      clearTimeout(klok);
      klok = setTimeout(bewaarZweef, 300);
    }).observe(el);
  }
  // The drawer sits inside the page view: keep its clicks, keys and scrolling
  // to itself, or the page view takes the focus back (typing in a field then
  // went to the app's shortcuts) and treats clicks as clicks on the sheet.
  for (const soort of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'click', 'dblclick', 'wheel', 'keydown', 'keyup', 'keypress', 'contextmenu']) {
    el.addEventListener(soort, (e) => e.stopPropagation());
    tab.addEventListener(soort, (e) => e.stopPropagation());
  }
  // The app takes the focus back after a click outside its own panels, so a
  // field in the drawer lost it before anything could be typed. Give it back.
  el.addEventListener('mousedown', (e) => {
    const veld = e.target.closest?.('input, textarea, select');
    if (!veld) return;
    const terug = () => { if (document.activeElement !== veld && veld.isConnected) veld.focus(); };
    setTimeout(terug, 0);
    setTimeout(terug, 60);
  });
  houder().append(el, tab);
  lade = { el, lijf, kies, extra, tab, tabjes, snel: null };
  zetCollabKnop();
  toonExtraTabjes();
  window.addEventListener('resize', plaats);
  // The page view moves and resizes as the app's side panels open and close.
  const mv = document.querySelector('.main-view');
  if (mv && typeof ResizeObserver !== 'undefined') { lade.waker = new ResizeObserver(plaats); lade.waker.observe(mv); }
  zetDockRuimte();
  hangInPaneel();
  volgPaneel(plek() === 'panel');
  // Auto-hide: a drawer opened by a selection folds away when nothing is
  // selected any more, whatever cleared the selection.
  lade.selKlok = setInterval(() => {
    if (!lade || !doorSelectie || !autoVerberg() || lade.el.hasAttribute('data-dicht')) return;
    let sel = null;
    try { sel = vorigApi?.getSelectedAnnotations?.(); } catch {}
    if (!Array.isArray(sel) || sel.length) return;
    if (overLade || lade.el.contains(lade.el.ownerDocument.activeElement)) return;
    zetOpen(false);
  }, 500);
  requestAnimationFrame(plaats);
  lijf.replaceChildren(leeg());
  zetTab('elementen');   // nothing selected yet: find and place
  zetOpen((gedockt() && !autoVerberg()) || (isOpen() && !autoVerberg() && plek() !== 'float'));
  return lade;
}

/**
 * Show a tab: 'eigenschappen' (the selected item) or 'elementen' (find and
 * place). Selecting an item shows Properties; with nothing selected the
 * drawer shows Elements. `opZoek` puts the cursor in the search box.
 */
function zetTab(naam, opZoek = false) {
  if (!lade) return;
  for (const t of lade.tabjes) t.toggleAttribute('data-aan', t.dataset.tab === naam);
  lade.lijf.hidden = naam !== 'eigenschappen';
  lade.kies.hidden = naam !== 'elementen';
  for (const id of EXTRA) lade.extra[id].vak.hidden = naam !== id;
  if (EXTRA.includes(naam)) {
    const t = extraTabs[naam], x = lade.extra[naam];
    if (!t || !tabAan(naam)) { zetTab('elementen'); return; }
    if (!x.el) { x.el = t.bouw(); x.vak.replaceChildren(x.el); }
    else t.ververs();
  }
  if (naam === 'elementen') {
    if (!lade.snel && api0) {
      const l = lade;
      import('./library/snelkies.js').then(({ maakSnelKies }) => {
        if (l !== lade || l.snel) return;
        l.snel = maakSnelKies(api0);
        l.kies.replaceChildren(l.snel.el);
        if (opZoek) l.snel.focus();
      }).catch((e) => console.warn('[seed43] elements tab:', e));
    } else if (opZoek) lade.snel?.focus();
    else lade.snel?.ververs();
  }
}

// The Seed43 Field extension (koppeling.js) can take the Collab tab's place:
// its tab shows instead, and Collab's own registration waits to come back.
let collabEigen = null;     // Collab's own tab, while the Field tab stands in for it
let collabVervanger = null; // { bouw, ververs, label, title } from the Field extension

/** Called by stamps/index.js and collab/index.js: `t` is { bouw, ververs }, or null to hide the tab. */
export function registreerLadeTab(id, t) {
  if (!EXTRA.includes(id)) throw new Error('unknown drawer tab ' + id);
  if (id === 'collab') { collabEigen = t; if (collabVervanger) return; }
  zetLadeTab(id, t);
}

/** The Field extension's tab in the Collab tab's place, or null to give Collab its tab back. */
export function vervangCollabTab(t) {
  collabVervanger = t || null;
  zetCollabKnop();
  zetLadeTab('collab', collabVervanger || collabEigen);
}

function zetCollabKnop() {
  const b = lade?.tabjes?.find((x) => x.dataset.tab === 'collab');
  if (!b) return;
  b.textContent = collabVervanger?.label || 'Collab';
  b.title = collabVervanger?.title || 'Seed43 Collab: share a PDF and mark it up together';
}

function zetLadeTab(id, t) {
  extraTabs[id] = t;
  if (!lade) return;
  const x = lade.extra[id];
  x.el = null;
  x.vak.replaceChildren();
  toonExtraTabjes();
  if (!x.vak.hidden) zetTab(t ? id : 'elementen');
}
export const registreerStempelTab = (t) => registreerLadeTab('stempels', t);

/**
 * Open the drawer on one of its tabs (the ribbon's Smart Stamps and Collab
 * buttons). A drawer that was switched off is switched on. With `wissel`, a
 * second press on the tab that is already showing closes the drawer.
 * Returns whether the drawer is now open on that tab.
 */
export function toonLadeTab(id, { wissel = false } = {}) {
  if (!lade) {
    try { localStorage.setItem(AAN, '1'); } catch {}
    maakLade();
    try { aanUitHook?.(true); } catch {}
  }
  if (!lade) return false;
  const alOpen = isOpen() && lade.tabjes.find((b) => b.dataset.tab === id)?.hasAttribute('data-aan');
  if (wissel && alOpen) { zetOpen(false); return false; }
  toonExtraTabjes();
  zetOpen(true);
  zetTab(id);
  return true;
}

function toonExtraTabjes() {
  for (const b of lade?.tabjes || []) {
    if (EXTRA.includes(b.dataset.tab)) b.hidden = !extraTabs[b.dataset.tab] || !tabAan(b.dataset.tab);
  }
}

export const ladeTabAan = tabAan;

/**
 * Ribbon: switch one of the drawer's tabs on or off ('stempels', 'collab').
 * On also opens the drawer on it (switching the drawer on if needed); off
 * hides the tab, and if it was showing, the drawer moves to Elements.
 * Returns whether the tab is now on.
 */
export function wisselLadeTab(id) {
  if (!EXTRA.includes(id)) return false;
  const aan = !tabAan(id);
  try {
    const v = JSON.parse(localStorage.getItem(TABS_AAN) || '{}') || {};
    v[id] = aan;
    localStorage.setItem(TABS_AAN, JSON.stringify(v));
  } catch {}
  if (aan) { toonLadeTab(id); return true; }
  if (lade) {
    const zichtbaar = !lade.extra[id].vak.hidden;
    toonExtraTabjes();
    if (zichtbaar) zetTab('elementen');
  }
  return false;
}

export function verwijderLade() {
  if (!lade) return;
  lade.el.remove();
  lade.tab.remove();
  document.querySelector('.s43d-menu')?.remove();
  clearInterval(lade.selKlok);
  if (buiten) sluitBuiten();
  volgPaneel(false);
  sectie?.remove();
  sectie = null;
  const mv = document.querySelector('.main-view');
  if (mv) { mv.style.marginRight = ''; mv.style.marginLeft = ''; }
  lade.waker?.disconnect();
  window.removeEventListener('resize', plaats);
  lade = null;
}

function leeg() {
  const d = document.createElement('div');
  d.className = 's43d-leeg';
  d.textContent = 'Select a Seed43 member, section, bolt group, bracing line or smart stamp to see its properties.';
  return d;
}

function notitie() {
  const n = document.createElement('div');
  n.style.cssText = 'padding:6px 8px;font-size:12px;opacity:.75;';
  n.textContent = plek() === 'float' ? 'Seed43 options are in the Seed43 Properties window.'
    : `Seed43 options are in the Seed43 Properties drawer (${plek().endsWith('left') ? 'left' : 'right'} of the page).`;
  return n;
}

// --- Following the selection ---------------------------------------------
//
// The drawer follows the selection itself (api.registerSelectionListener),
// so it works while the app's own Properties panel is closed or folded up.
// Its form edits a copy of the annotation; the changes of one edit go to the
// app as one api.applyAnnotationBatch update (one undo step), after which the
// form is drawn again from the updated annotation.

let teller = 0;     // goes up with every form shown; a pending clear checks it
let laatstGetoond = null;   // the single item last shown in Properties
let gidsHook = null;
const gidsGezien = new Set();   // ids the guide was shown for this session

/** `fn(ann)` runs when a Seed43 item's properties are on show in the open drawer. */
export function bijEigenschappen(fn) { gidsHook = fn; }

let hintHook = null;
const hintGezien = new Set();
/** `fn(ann, open)` runs when a Seed43 item is selected while the drawer is closed or off. */
export function bijGeslotenEigenschappen(fn) { hintHook = fn; }
function meldGesloten(ann) {
  if (!ann || !hintHook || hintGezien.has(ann.id)) return;
  hintGezien.add(ann.id);
  const open = () => {
    if (!vensterAan()) { try { localStorage.setItem(AAN, '1'); } catch {} aanUitHook?.(true); }
    maakLade();
    zetOpen(true);
    if (ann) {
      const vers = vorigApi?.getAnnotations?.().find((a) => a.id === ann.id);
      if (vers && vorigRender[vers.type]) toon(vorigApi, vorigRender[vers.type], vers);
    }
  };
  setTimeout(() => {
    try {
      lade?.tab.toggleAttribute('data-wijs', false);
      void lade?.tab.offsetWidth;
      lade?.tab.toggleAttribute('data-wijs', true);
      hintHook(ann, open);
    } catch {}
  }, 0);
}
let vorigApi = null;
let aanUitHook = null;
/** `fn(aan)` runs when the drawer is switched on from the hint (the ribbon button follows). */
export function bijAanUit(fn) { aanUitHook = fn; }
const vorigRender = {};
function meldGids() {
  const ann = laatstGetoond;
  if (!ann || !gidsHook || !lade || lade.el.hasAttribute('data-dicht') || lade.lijf.hidden) return;
  if (gidsGezien.has(ann.id)) return;
  gidsGezien.add(ann.id);
  try { gidsHook(ann); } catch {}
}
let wis = null;

function kopieVan(ann) {
  try { return structuredClone(ann); } catch { return JSON.parse(JSON.stringify(ann)); }
}

function toon(api, renderFn, ann) {
  teller++;
  const l = maakLade();
  const id = ann.id;
  const lees = () => api.getAnnotations?.().find((a) => a.id === id) || ann;
  const werk = kopieVan(lees());
  let wachtend = null;
  const update = (sleutel, waarde) => {
    werk[sleutel] = waarde;
    if (!wachtend) {
      wachtend = {};
      queueMicrotask(() => {
        const changes = wachtend;
        wachtend = null;
        try { api.applyAnnotationBatch([{ op: 'update', id, changes }]); } catch (e) { console.warn('[seed43] properties update:', e); }
        try { api.redrawAnnotations?.(); } catch {}
        // Again on the next frame: the desktop app can still be busy with the
        // update on the first redraw, and the sheet then only changed after a click.
        requestAnimationFrame(() => { try { api.redrawAnnotations?.(); } catch {} });
        const scroll = l.lijf.scrollTop;
        toon(api, renderFn, lees());
        l.lijf.scrollTop = scroll;
      });
    }
    wachtend[sleutel] = waarde;
  };
  let dom = null;
  try { dom = renderFn(werk, update, () => {}, () => {}); } catch (e) { console.warn('[seed43] properties:', e); }
  l.lijf.replaceChildren(dom || leeg());
  zetTab('eigenschappen');
  laatstGetoond = ann;
  meldGids();
}

/**
 * Register the properties form for a Seed43 annotation type. With the drawer
 * on, the form shows in the drawer and the app's panel gets a one-line note;
 * with it off, the form shows in the app's panel as before.
 */
export function registreerEigenschappen(api, type, renderFn) {
  vorigApi = api;
  vorigRender[type] = renderFn;
  api0 = api0 || api;
  api.registerPropertyPanel(type, (ann, update, commit, cancel) => {
    if (inAppPaneel()) {
      // Drawer off: the form is in the app's Properties panel; the editing
      // guide shows the first time each item is selected there.
      return renderFn(ann, update, commit, cancel);
    }
    if (!ann) { try { renderFn(null, update, commit, cancel); } catch {} return null; }
    // In the panel already as our own section: no note as well.
    return plek() === 'panel' ? null : notitie();
  });
  api.registerSelectionListener(type, (ann) => {
    // Deselected: the next selection may show the card and guide again
    // (they show on every new selection until switched off).
    if (!ann) { hintGezien.clear(); gidsGezien.clear(); }
    if (!vensterAan()) {
      if (ann) meldGesloten(ann);
      return;
    }
    if (ann) {
      clearTimeout(wis);
      toon(api, renderFn, ann);
      // Auto-hide: selecting a Seed43 item opens it.
      if (autoVerberg()) { zetOpen(true); doorSelectie = true; }
      else if (lade?.el.hasAttribute('data-dicht')) meldGesloten(ann);
      return;
    }
    // A deselect calls every type's listener: clear once, unless something
    // was selected again straight after (moving to another Seed43 item).
    const nu = teller;
    clearTimeout(wis);
    wis = setTimeout(() => {
      if (teller !== nu || !lade) return;
      lade.lijf.replaceChildren(leeg());
      zetTab('elementen');
      // Auto-hide: nothing selected any more, so it folds away (not while the
      // pointer is on it or something in it has the focus).
      if (autoVerberg() && !lade.el.hasAttribute('data-dicht') && !overLade
        && !lade.el.contains(lade.el.ownerDocument.activeElement)) zetOpen(false);
    }, 0);
  });
}

/** Start: show the drawer's tab when the drawer is switched on. */
export function startLade(api) {
  api0 = api;
  if (vensterAan()) maakLade();
}

/** Ribbon: Properties drawer on or off. Returns whether it is now on. */
export function wisselVenster() {
  const aan = !vensterAan();
  try { localStorage.setItem(AAN, aan ? '1' : '0'); } catch {}
  if (aan) { maakLade(); zetOpen(true); } else verwijderLade();
  return aan;
}

// --- Several Seed43 items selected -----------------------------------------
//
// Needs api.onSelectionChange and api.getSelectedAnnotations (Open PDF Studio
// builds that have them). The single-item listeners report "nothing" for a
// multi-select; this shows one shared form for all of them instead.

/**
 * `typen`: the annotation types to include; `bouw(api, anns, opnieuw)` builds
 * the shared form, `opnieuw()` draws it again after a change.
 */
export function registreerMeervoud(api, typen, bouw) {
  if (typeof api.onSelectionChange !== 'function') return null;
  const toonMeer = (sel) => {
    if (inAppPaneel()) return;
    const onze = (sel || []).filter((a) => typen.includes(a.type));
    if (onze.length < 2) return;
    teller++;
    clearTimeout(wis);
    const l = maakLade();
    const ids = onze.map((a) => a.id);
    const opnieuw = () => {
      const vers = (api.getAnnotations?.() || []).filter((a) => ids.includes(a.id));
      toonMeer(vers);
    };
    let dom = null;
    try { dom = bouw(api, onze, opnieuw); } catch (e) { console.warn('[seed43] properties (several):', e); }
    const scroll = l.lijf.scrollTop;
    l.lijf.replaceChildren(dom || leeg());
    l.lijf.scrollTop = scroll;
    zetTab('eigenschappen');
  };
  return api.onSelectionChange(toonMeer);
}
