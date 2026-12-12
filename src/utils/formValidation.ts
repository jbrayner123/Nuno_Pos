// Replaces the browser's native validation bubbles ("Please fill out this field")
// with a Spanish message styled like the rest of the app. Validation rules are
// unchanged: the browser still blocks the submit; only the message is ours.

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const messageFor = (el: Field): string => {
  const v = el.validity;
  if (v.valueMissing) {
    if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) return 'Elige una opción';
    if (el instanceof HTMLInputElement && el.type === 'file') return 'Elige un archivo';
    return 'Completa este campo';
  }
  if (v.typeMismatch) {
    if (el instanceof HTMLInputElement && el.type === 'email') return 'Escribe un correo válido, como ana@correo.com';
    if (el instanceof HTMLInputElement && el.type === 'url') return 'Escribe un enlace válido, como https://…';
    return 'Revisa este dato';
  }
  if (v.rangeUnderflow) return `El mínimo es ${(el as HTMLInputElement).min}`;
  if (v.rangeOverflow) return `El máximo es ${(el as HTMLInputElement).max}`;
  if (v.stepMismatch) return 'Escribe un número válido';
  if (v.tooShort) return `Escribe al menos ${(el as HTMLInputElement).minLength} caracteres`;
  if (v.tooLong) return `Máximo ${(el as HTMLInputElement).maxLength} caracteres`;
  if (v.badInput) return 'Escribe un número';
  if (v.patternMismatch) return el.title || 'Revisa el formato';
  return 'Revisa este dato';
};

let bubble: HTMLDivElement | null = null;
let hideTimer: ReturnType<typeof setTimeout> | null = null;
let lastShown = 0;

const hide = () => {
  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = null;
  bubble?.remove();
  bubble = null;
};

const show = (el: Field) => {
  hide();
  const r = el.getBoundingClientRect();
  bubble = document.createElement('div');
  bubble.setAttribute('role', 'alert');
  bubble.className = 'nuno-validation';
  bubble.innerHTML =
    '<span class="material-symbols-outlined">error</span><span class="nuno-validation-text"></span>';
  (bubble.querySelector('.nuno-validation-text') as HTMLElement).textContent = messageFor(el);
  document.body.appendChild(bubble);

  const bw = bubble.offsetWidth;
  const left = Math.min(Math.max(8, r.left), window.innerWidth - bw - 8);
  const below = r.bottom + 8 + bubble.offsetHeight < window.innerHeight;
  bubble.style.left = `${left}px`;
  bubble.style.top = below ? `${r.bottom + 8}px` : `${r.top - bubble.offsetHeight - 8}px`;
  bubble.dataset.side = below ? 'below' : 'above';

  hideTimer = setTimeout(hide, 3500);
  const clear = () => {
    hide();
    el.removeEventListener('input', clear);
    el.removeEventListener('blur', clear);
  };
  el.addEventListener('input', clear);
  el.addEventListener('blur', clear);
};

export const enableSpanishValidation = () => {
  document.addEventListener(
    'invalid',
    (e) => {
      const el = e.target as Field;
      e.preventDefault(); // no native English bubble
      // A submit fires 'invalid' for every bad field: only point at the first one
      const now = Date.now();
      if (now - lastShown < 120) return;
      lastShown = now;
      el.focus({ preventScroll: false });
      requestAnimationFrame(() => show(el));
    },
    true
  );
  window.addEventListener('scroll', hide, true);
  window.addEventListener('resize', hide);
};
