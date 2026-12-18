import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Empleado } from '../../types';
import { useApp } from '../../context/AppContext';
import { tieneAccesoTotal } from '../../utils/permissions';
import { AvatarCropper } from './AvatarCropper';

import { resolveAvatarUrl, avatarMilena, avatarKatherin } from '../../utils/avatarHelper';

interface AvatarModalProps {
  isOpen: boolean;
  onClose: () => void;
  empleado?: Empleado | null;
}

const field =
  'w-full h-11 rounded-2xl bg-[#f5f6fa] border border-[#ecedf2] px-4 text-sm text-[#1c1c1e] placeholder:text-gray-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#a6dcd4] transition-colors';
const label = 'text-xs font-semibold text-gray-500 mb-1.5 block';

export const AvatarModal: React.FC<AvatarModalProps> = ({ isOpen, onClose, empleado }) => {
  const { updateEmpleadoAvatar, updateEmpleado, empleados, currentUser } = useApp();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [tab, setTab] = useState<'foto' | 'datos'>('foto');
  const [cropSrc, setCropSrc] = useState<string | null>(null); // photo being arranged

  // Editable account details
  const [nombre, setNombre] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');

  useEffect(() => {
    if (!isOpen || !empleado) return;
    setNombre(empleado.nombre_completo || '');
    setUsername(empleado.username || '');
    setEmail(empleado.email || '');
    setPassword('');
    setPassword2('');
    setErrorMsg('');
    setTab('foto');
    setCropSrc(null);
  }, [isOpen, empleado?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !empleado) return null;

  // Your own profile, or any profile when you have full access
  const canEdit = currentUser?.id === empleado.id || tieneAccesoTotal(currentUser);
  const currentAvatar = resolveAvatarUrl(empleado.avatar_url, empleado.id);

  const presetAvatars = [
    { id: 'milena', name: 'Coco', hint: 'Gato blanco', url: avatarMilena },
    { id: 'katherin', name: 'Marty', hint: 'Gato naranja', url: avatarKatherin },
  ];

  const flash = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(''), 3000);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Elige una imagen (PNG, JPG o WebP).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setErrorMsg('');
        setCropSrc(reader.result); // let the person arrange it before saving
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveDatos = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const cleanUser = username.trim().toLowerCase();
    if (!nombre.trim()) return setErrorMsg('Escribe un nombre.');
    if (cleanUser && empleados.some((x) => x.id !== empleado.id && (x.username || '').toLowerCase() === cleanUser)) {
      return setErrorMsg('Ese usuario ya lo tiene otra persona.');
    }
    if (password && !/^\d{4}$/.test(password)) return setErrorMsg('El PIN debe tener exactamente 4 números.');
    if (password && password !== password2) return setErrorMsg('Los PIN no coinciden.');

    updateEmpleado(empleado.id, {
      nombre_completo: nombre.trim(),
      username: cleanUser || empleado.username,
      email: email.trim() || empleado.email,
      ...(password ? { password: password.trim() } : {}),
    });
    setPassword('');
    setPassword2('');
    flash('¡Listo! Datos guardados.');
  };

  return (
    <AnimatePresence>
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1c1c1e]/55 backdrop-blur-sm font-body cursor-pointer"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 16 }}
          transition={{ type: 'spring', stiffness: 320, damping: 25 }}
          className="w-full max-w-md bg-white rounded-[28px] neo-shadow-xl flex flex-col overflow-hidden cursor-default"
        >
          {/* Header */}
          <div className="px-6 pt-6 pb-4 bg-[#fadadd]/45 flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-12 h-12 rounded-2xl bg-[#fadadd] text-[#765469] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-2xl">account_circle</span>
              </span>
              <div className="min-w-0">
                <h3 className="font-display font-bold text-lg text-[#1c1c1e] truncate">{empleado.nombre_completo}</h3>
                <p className="text-xs text-[#1c1c1e]/60">
                  {empleado.rol === 'administrador' ? 'Administrador' : 'Cajero'}
                  {empleado.username && ` · @${empleado.username}`}
                </p>
              </div>
            </div>
            <button onClick={onClose} className="nuno-close" title="Cerrar ventana">
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>

          {/* Tabs */}
          {canEdit && (
            <div className="px-6 pt-4">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[#f5f6fa]">
                {([
                  { id: 'foto', label: 'Foto', icon: 'photo_camera' },
                  { id: 'datos', label: 'Mis datos', icon: 'badge' },
                ] as const).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setTab(t.id);
                      setErrorMsg('');
                    }}
                    className={`rounded-full py-2 text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                      tab === t.id ? 'bg-white text-[#2f7d7d] shadow-sm' : 'text-gray-500 hover:text-[#1c1c1e]'
                    }`}
                  >
                    <span className="material-symbols-outlined text-base">{t.icon}</span>
                    {t.id === 'datos' && currentUser?.id !== empleado.id ? 'Datos' : t.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {(successMsg || errorMsg) && (
            <div
              className={`mx-6 mt-4 rounded-2xl px-4 py-2.5 text-sm font-semibold flex items-center gap-2 ${
                errorMsg ? 'bg-[#ffdad6] text-[#d9534f]' : 'bg-[#dcfce7] text-[#166534]'
              }`}
            >
              <span className="material-symbols-outlined text-lg">{errorMsg ? 'error' : 'check_circle'}</span>
              {errorMsg || successMsg}
            </div>
          )}

          <input type="file" ref={fileInputRef} accept="image/*" onChange={handleFileChange} className="hidden" />

          {canEdit && tab === 'foto' && cropSrc ? (
            <div className="p-6">
              <AvatarCropper
                src={cropSrc}
                onCancel={() => setCropSrc(null)}
                onSave={(dataUrl) => {
                  updateEmpleadoAvatar(empleado.id, dataUrl);
                  setCropSrc(null);
                  flash('¡Listo! Foto guardada.');
                }}
              />
            </div>
          ) : tab === 'foto' || !canEdit ? (
            <div className="p-6 flex flex-col items-center gap-5">
              <div className="relative group/photo">
                <div className="w-44 h-44 rounded-full overflow-hidden bg-[#ffd8ed] shadow-[0_18px_40px_-18px_rgba(14,28,46,0.45)]">
                  <img src={currentAvatar} alt={empleado.nombre_completo} className="w-full h-full object-cover select-none" />
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="Cambiar foto"
                    className="absolute bottom-1 right-1 w-11 h-11 rounded-full bg-[#a6dcd4] hover:bg-[#8fcfc6] text-[#1c1c1e] flex items-center justify-center shadow-md cursor-pointer transition-colors"
                  >
                    <span className="material-symbols-outlined text-xl">edit</span>
                  </button>
                )}
              </div>

              {canEdit && (
                <button
                  type="button"
                  onClick={() => setCropSrc(currentAvatar)}
                  className="-mt-1 rounded-full px-4 py-1.5 bg-[#f5f6fa] hover:bg-[#a6dcd4]/40 text-sm font-semibold text-[#1c1c1e] flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-base">crop</span>
                  Acomodar foto
                </button>
              )}

              {canEdit && (
                <div className="w-full flex flex-col gap-3">
                  <span className={label}>O elige uno de estos</span>
                  <div className="grid grid-cols-2 gap-2">
                    {presetAvatars.map((preset) => {
                      const isSelected = currentAvatar === preset.url;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            updateEmpleadoAvatar(empleado.id, preset.url);
                            flash('¡Listo! Foto cambiada.');
                          }}
                          className={`flex items-center gap-2.5 p-2 rounded-2xl border text-left cursor-pointer transition-colors ${
                            isSelected ? 'bg-[#a6dcd4]/40 border-[#a6dcd4]' : 'bg-white border-[#ecedf2] hover:bg-[#f5f6fa]'
                          }`}
                        >
                          <img src={preset.url} alt={preset.name} className="w-9 h-9 rounded-full object-cover shrink-0" />
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold text-[#1c1c1e]">{preset.name}</span>
                            <span className="block text-[11px] text-gray-500">{preset.hint}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-3 rounded-full bg-[#f5f6fa] hover:bg-[#e8e9ef] text-[#1c1c1e] font-semibold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-lg">upload_file</span>
                    Subir una foto
                  </button>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleSaveDatos} className="p-6 flex flex-col gap-3">
              <div>
                <label className={label}>Nombre *</label>
                <input type="text" required value={nombre} onChange={(e) => setNombre(e.target.value)} className={field} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={label}>Usuario</label>
                  <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} className={field} />
                </div>
                <div>
                  <label className={label}>Correo</label>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
                </div>
              </div>
              <div className="rounded-2xl bg-[#f5f6fa] p-3 flex flex-col gap-2">
                <span className="text-xs font-semibold text-[#1c1c1e] flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-base text-[#2f7d7d]">lock</span>
                  Cambiar PIN (opcional)
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    maxLength={4}
                    placeholder="Nuevo PIN"
                    value={password}
                    onChange={(e) => setPassword(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className={`${field} bg-white`}
                  />
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    maxLength={4}
                    placeholder="Repítelo"
                    value={password2}
                    onChange={(e) => setPassword2(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className={`${field} bg-white`}
                  />
                </div>
              </div>
              <button
                type="submit"
                className="mt-1 w-full py-3 rounded-full bg-[#1c1c1e] hover:bg-[#3a3a3e] text-white font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg">save</span>
                Guardar cambios
              </button>
            </form>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
