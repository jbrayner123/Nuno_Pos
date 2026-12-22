import avatarMilena from '../assets/avatar-milena.png';
import avatarKatherin from '../assets/avatar-katherin.png';

export { avatarMilena, avatarKatherin };

export function resolveAvatarUrl(url?: string | null, empleadoId?: string): string {
  if (!url) {
    return empleadoId === 'emp-katherin' ? avatarKatherin : avatarMilena;
  }
  // Vite le agrega letras al nombre: avatar-milena-Ab12.png
  if (/avatar-milena[^/]*\.png/.test(url)) return avatarMilena;
  if (/avatar-katherin[^/]*\.png/.test(url)) return avatarKatherin;
  return url;
}
