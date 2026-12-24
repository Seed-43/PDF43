// Edit and Delete lay a transparent layer over the sheet, which would also
// swallow the middle mouse button. This hands a middle-button press to the
// app underneath and steps aside until it is let go, so panning still works.

export function laatSchuiven(laag) {
  laag.addEventListener('pointerdown', (e) => {
    if (e.button !== 1) return;
    laag.style.pointerEvents = 'none';
    const onder = document.elementFromPoint(e.clientX, e.clientY);
    const maak = (K, type) => new K(type, { bubbles: true, cancelable: true, composed: true, clientX: e.clientX, clientY: e.clientY,
      screenX: e.screenX, screenY: e.screenY, button: 1, buttons: 4, ...(K === PointerEvent ? { pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: true } : {}) });
    onder?.dispatchEvent(maak(PointerEvent, 'pointerdown'));
    onder?.dispatchEvent(maak(MouseEvent, 'mousedown'));
    e.preventDefault();
    const terug = () => {
      laag.style.pointerEvents = '';
      window.removeEventListener('pointerup', terug, true);
      window.removeEventListener('pointercancel', terug, true);
    };
    window.addEventListener('pointerup', terug, true);
    window.addEventListener('pointercancel', terug, true);
  });
}

/**
 * Keep the input layer and the drawing over the sheet area only, so the
 * thumbnails, page buttons, tabs and panels of the app keep working. Returns
 * the function that stops it.
 */
export function overBlad(laag, doek) {
  const cont = document.getElementById('pdf-container');
  const pas = () => {
    const b = cont?.getBoundingClientRect();
    if (!b?.width) return;
    const w = cont.clientWidth || b.width, h = cont.clientHeight || b.height;   // without the scroll bars
    Object.assign(laag.style, { inset: 'auto', left: `${b.left}px`, top: `${b.top}px`, width: `${w}px`, height: `${h}px` });
    doek.style.clipPath = `inset(${b.top}px ${Math.max(0, window.innerWidth - b.left - w)}px ${Math.max(0, window.innerHeight - b.top - h)}px ${b.left}px)`;
  };
  pas();
  const klok = setInterval(pas, 300);   // panels can move the sheet area without resizing it
  const ro = cont && typeof ResizeObserver === 'function' ? new ResizeObserver(pas) : null;
  ro?.observe(cont);
  window.addEventListener('resize', pas);
  return () => { clearInterval(klok); ro?.disconnect(); window.removeEventListener('resize', pas); };
}
