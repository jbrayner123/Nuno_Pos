// Letras, logo y fotos para las tarjetas de Telegram, como direcciones completas
// (la tarjeta se dibuja en otra ventana, así que no sirven las rutas relativas).
import fuenteTitulo from '../assets/fonts/BricolageGrotesque-Bold.ttf?url';
import fuenteTexto from '../assets/fonts/Figtree-Medium.ttf?url';
import fuenteTextoFuerte from '../assets/fonts/Figtree-ExtraBold.ttf?url';
import logo from '../assets/nuno-logo.png';
import type { RecursosTarjeta } from './tarjetasTelegram';

export const completa = (u?: string) => {
  if (!u) return undefined;
  if (/^(nuno-img:|data:|file:|https?:)/i.test(u)) return u;
  try {
    return new URL(u.replace(/^\/+/, ''), document.baseURI).href;
  } catch {
    return undefined;
  }
};

export const recursosTarjeta = (): RecursosTarjeta => ({
  fuenteTitulo: completa(fuenteTitulo),
  fuenteTexto: completa(fuenteTexto),
  fuenteTextoFuerte: completa(fuenteTextoFuerte),
  logo: completa(logo),
});
