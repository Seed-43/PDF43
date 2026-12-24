// The bars of Edit and Delete: one slim row over the sheet that can be
// dragged aside by its grip or its text, and comes back where it was left.

const RAND = 6;
/** The text keeps one width and at most two lines, so the buttons never move under the pointer. */
export const BALK_TEKST = 'flex:0 1 300px;width:300px;min-width:160px;font-size:12px;line-height:1.25;';

/** `sleutel`: where the place is kept. `boven`: top edge (px) when it was never moved. */
export function maakVersleepbaar(el, handvat, sleutel, boven) {
  // left:50% alone would limit the row to half the window and wrap it.
  el.style.width = 'max-content';
  const zet = (x, y) => {
    const b = el.getBoundingClientRect();
    const mx = Math.max(RAND, window.innerWidth - b.width - RAND), my = Math.max(RAND, window.innerHeight - b.height - RAND);
    el.style.transform = 'none';
    el.style.left = `${Math.round(Math.min(mx, Math.max(RAND, x)))}px`;
    el.style.top = `${Math.round(Math.min(my, Math.max(RAND, y)))}px`;
  };
  let plek = null;
  try { const p = JSON.parse(localStorage.getItem(sleutel)); if (Number.isFinite(p?.x) && Number.isFinite(p?.y)) plek = p; } catch {}
  if (plek) zet(plek.x, plek.y); else el.style.top = `${boven}px`;

  const greep = document.createElement('span');
  greep.textContent = '⠿';
  greep.title = 'Drag to move this bar';
  greep.setAttribute('aria-hidden', 'true');
  greep.style.cssText = 'opacity:.5;font-size:15px;line-height:1;margin-left:-4px;';
  el.prepend(greep);
  for (const h of [greep, handvat]) {
    h.style.cursor = 'move'; h.style.touchAction = 'none'; h.style.userSelect = 'none';
    let van = null;
    h.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const b = el.getBoundingClientRect();
      van = [e.clientX - b.left, e.clientY - b.top];
      try { h.setPointerCapture(e.pointerId); } catch {}
      e.preventDefault();
    });
    h.addEventListener('pointermove', (e) => { if (van) zet(e.clientX - van[0], e.clientY - van[1]); });
    const los = () => {
      if (!van) return;
      van = null;
      const b = el.getBoundingClientRect();
      plek = { x: b.left, y: b.top };
      try { localStorage.setItem(sleutel, JSON.stringify(plek)); } catch {}
    };
    h.addEventListener('pointerup', los);
    h.addEventListener('pointercancel', los);
  }
  // Text that grows, or a smaller window, must not push it off the screen.
  const past = () => { if (plek) zet(plek.x, plek.y); };
  window.addEventListener('resize', past);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(past) : null;
  ro?.observe(el);
  return () => { window.removeEventListener('resize', past); ro?.disconnect(); };
}
