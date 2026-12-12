/** Caja gris con brillo suave mientras carga (como skeleton.dart de Nuno-Baños). */
export function Esqueleto({ className = '' }: { className?: string }) {
  return <div aria-hidden className={`esqueleto bg-nube rounded-campo ${className}`} />;
}
