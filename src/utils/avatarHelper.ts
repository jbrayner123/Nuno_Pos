import avatarMilena from '../assets/avatar-milena.png';
import avatarKatherin from '../assets/avatar-katherin.png';

export { avatarMilena, avatarKatherin };

export function resolveAvatarUrl(url?: string | null, empleadoId?: string): string {
  if (!url) {
    return empleadoId === 'emp-katherin' ? avatarKatherin : avatarMilena;
  }
  if (url === '/avatars/avatar-milena.png' || url.includes('avatar-milena.png')) {
    return avatarMilena;
  }
  if (url === '/avatars/avatar-katherin.png' || url.includes('avatar-katherin.png')) {
    return avatarKatherin;
  }
  return url;
}
