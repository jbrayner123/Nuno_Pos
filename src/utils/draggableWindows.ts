/**
 * Makes every modal window movable: drag it by its top area (the title bar).
 * Resizing is handled in CSS (index.css) with `resize: both`.
 * Purely visual — it only moves the window on screen.
 */
const PANEL_SELECTOR = '.neo-shadow-xl, .neo-shadow-2xl';
const INTERACTIVE_SELECTOR =
  'button, a, input, select, textarea, label, summary, [role="button"], [contenteditable="true"]';
const HANDLE_ZONE_PX = 76;

let installed = false;

const readTranslate = (el: HTMLElement): [number, number] => {
  const raw = el.style.translate;
  if (!raw || raw === 'none') return [0, 0];
  const [x, y] = raw.split(' ').map((v) => parseFloat(v) || 0);
  return [x || 0, y || 0];
};

export function enableDraggableWindows() {
  if (installed || typeof document === 'undefined') return;
  installed = true;

  document.addEventListener('pointerdown', (e: PointerEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (!target || target.closest(INTERACTIVE_SELECTOR)) return;

    const panel = target.closest(PANEL_SELECTOR) as HTMLElement | null;
    if (!panel || !panel.parentElement?.closest('.fixed.inset-0')) return;

    const rect = panel.getBoundingClientRect();
    if (e.clientY - rect.top > HANDLE_ZONE_PX) return;

    const [startTx, startTy] = readTranslate(panel);
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;

    const handleMove = (ev: PointerEvent) => {
      let dx = ev.clientX - startX;
      let dy = ev.clientY - startY;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      moved = true;

      // Keep the title bar reachable inside the screen
      dy = Math.max(dy, 4 - rect.top);
      dy = Math.min(dy, window.innerHeight - 60 - rect.top);
      dx = Math.max(dx, 80 - rect.right);
      dx = Math.min(dx, window.innerWidth - 80 - rect.left);

      panel.style.translate = `${startTx + dx}px ${startTy + dy}px`;
      document.body.style.userSelect = 'none';
      panel.style.cursor = 'grabbing';
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      document.body.style.userSelect = '';
      panel.style.cursor = '';
      if (moved) {
        // A drag that ends over the dark backdrop must not close the window
        const swallowClick = (ce: MouseEvent) => {
          ce.stopPropagation();
          ce.preventDefault();
        };
        window.addEventListener('click', swallowClick, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', swallowClick, true), 0);
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  });
}
