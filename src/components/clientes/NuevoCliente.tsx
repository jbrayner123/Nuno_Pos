// Un solo formulario de "Nuevo cliente" para la Caja, Clientes y Fiados.
// Si hay conexión con Nuno-Baños y se escribe una mascota, el cliente también se crea allá
// (una sola lista de clientes); si no, queda guardado en la caja.
import React, { useState } from 'react';
import type { Cliente } from '../../types';
import { useApp } from '../../context/AppContext';
import { formatTelefono } from '../../utils/formatters';
import { estadoBanos, rpcBanos } from '../../services/banos';
import { Aviso, Segmentos, Titulo, Ventana, botonChico, botonPrincipal, botonSuave, campo, etiqueta } from '../common/formulario';
import { llaveTel } from '../../utils/clientesBanos';
import { avisar } from '../../utils/dialogos';

interface MascotaForm {
  nombre: string;
  especie: 'perro' | 'gato';
  raza: string;
}

const vacia = (): MascotaForm => ({ nombre: '', especie: 'perro', raza: '' });

/** Crea el cliente en Nuno-Baños con su primera mascota y agrega las demás. Devuelve los ids de allá. */
const crearEnBanos = async (nombre: string, telefono: string, mascotas: MascotaForm[]) => {
  const r = await rpcBanos<{ client_id: string; pet_id: string }[]>('create_client_with_pet', {
    p_client_name: nombre,
    p_phone: telefono,
    p_pet_name: mascotas[0].nombre,
    p_age: null,
    p_observations: '',
  });
  const fila = Array.isArray(r.datos) ? r.datos[0] : undefined;
  if (!r.ok || !fila) return { ok: false as const, error: r.error };
  const petIds = [fila.pet_id];
  for (const m of mascotas.slice(1)) {
    const otra = await rpcBanos<string>('add_pet_to_client', { p_client_id: fila.client_id, p_pet_name: m.nombre, p_age: null, p_observations: '' });
    petIds.push(otra.ok && otra.datos ? String(otra.datos) : '');
  }
  return { ok: true as const, clientId: fila.client_id, petIds };
};

export const NuevoCliente: React.FC<{
  /** Lo que ya se escribió al buscar (si son números, va al teléfono). */
  inicial?: string;
  onCerrar: () => void;
  onCreado: (c: Cliente) => void;
}> = ({ inicial = '', onCerrar, onCreado }) => {
  const { clientes, addCliente, addMascota, updateCliente } = useApp();
  const esNumero = /^\+?[\d\s]{5,}$/.test(inicial.trim());
  const [nombre, setNombre] = useState(esNumero ? '' : inicial.trim());
  const [telefono, setTelefono] = useState(esNumero ? inicial.replace(/\D/g, '').slice(-10) : '');
  const [direccion, setDireccion] = useState('');
  const [mascotas, setMascotas] = useState<MascotaForm[]>([vacia()]);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const digitos = telefono.replace(/\D/g, '');
  const repetido = digitos.length >= 7 ? clientes.find((c) => llaveTel(c.telefono) === llaveTel(digitos)) : undefined;
  const cambiar = (i: number, d: Partial<MascotaForm>) => setMascotas(mascotas.map((m, k) => (k === i ? { ...m, ...d } : m)));

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!nombre.trim()) return setError('Escribe el nombre del cliente.');
    if (digitos.length !== 10) return setError('El celular debe tener 10 números (ej: 300 123 4567).');
    if (repetido) {
      onCreado(repetido);
      return;
    }
    const conNombre = mascotas.filter((m) => m.nombre.trim()).map((m) => ({ ...m, nombre: m.nombre.trim(), raza: m.raza.trim() }));
    setGuardando(true);
    let enBanos: Awaited<ReturnType<typeof crearEnBanos>> | null = null;
    if (conNombre.length > 0 && (await estadoBanos()).configurado) {
      enBanos = await crearEnBanos(nombre.trim(), digitos, conNombre);
    }
    const nuevo = addCliente({ nombre_completo: nombre.trim(), telefono: formatTelefono(digitos), ...(direccion.trim() ? { notas: direccion.trim() } : {}), ...(enBanos?.ok ? { banos_id: enBanos.clientId } : {}) });
    if (enBanos?.ok && nuevo.banos_id !== enBanos.clientId) updateCliente(nuevo.id, { banos_id: enBanos.clientId });
    conNombre.forEach((m, i) =>
      addMascota({
        cliente_id: nuevo.id,
        nombre: m.nombre,
        especie: m.especie,
        raza: m.raza || 'Criollo',
        ...(enBanos?.ok && enBanos.petIds[i] ? { banos_id: enBanos.petIds[i] } : {}),
      })
    );
    setGuardando(false);
    if (enBanos && !enBanos.ok) {
      // Se guardó en la caja; se avisa sin bloquear
      void avisar(`Quedó guardado en la caja, pero no se pudo crear en Nuno-Baños (${enBanos.error || 'sin conexión'}). Puedes crearlo allá después.`, { titulo: 'Cliente guardado' });
    }
    onCreado({ ...nuevo, ...(enBanos?.ok ? { banos_id: enBanos.clientId } : {}) });
  };

  return (
    <Ventana titulo="Nuevo cliente" subtitulo="Si le pones una mascota, también queda en Nuno-Baños" icono="person_add" onCerrar={onCerrar} ancho="max-w-lg">
      <form onSubmit={guardar} className="flex flex-col gap-5" noValidate>
        {error && <Aviso tipo="error">{error}</Aviso>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="nc-nombre" className={etiqueta}>
              Nombre y apellido
            </label>
            <input id="nc-nombre" autoFocus={!esNumero} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej: Laura Gómez" className={campo} data-scanner-ignore="true" />
          </div>
          <div>
            <label htmlFor="nc-telefono" className={etiqueta}>
              Celular
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-gray-400">+57</span>
              <input
                id="nc-telefono"
                autoFocus={esNumero}
                inputMode="numeric"
                value={digitos.replace(/^(\d{3})(\d{0,3})(\d{0,4}).*/, (_, a, b, c) => [a, b, c].filter(Boolean).join(' '))}
                onChange={(e) => setTelefono(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="300 123 4567"
                className={`${campo} pl-12 font-mono`}
                data-scanner-ignore="true"
              />
            </div>
          </div>
        </div>
        <div>
          <label htmlFor="nc-direccion" className={etiqueta}>
            Dirección <span className="font-normal text-gray-400">(opcional)</span>
          </label>
          <div className="relative">
            <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-lg text-gray-400">location_on</span>
            <input id="nc-direccion" value={direccion} onChange={(e) => setDireccion(e.target.value)} placeholder="Ej: Carrera 112 #44-21, barrio…" className={`${campo} pl-11`} data-scanner-ignore="true" />
          </div>
        </div>
        {repetido && (
          <Aviso tipo="info" icono="person_search">
            Ese celular ya es de <strong>{repetido.nombre_completo}</strong>. Al guardar se elige ese cliente.
          </Aviso>
        )}

        <div>
          <Titulo texto="Mascotas" detalle="Opcional">
            <button type="button" className={botonChico} onClick={() => setMascotas([...mascotas, vacia()])}>
              <span className="material-symbols-outlined text-base">add</span>
              Otra mascota
            </button>
          </Titulo>
          <div className="flex flex-col gap-2">
            {mascotas.map((m, i) => (
              <div key={i} className="anim-subir rounded-2xl bg-[#f5f6fa] p-3 grid grid-cols-1 sm:grid-cols-[1fr_150px] gap-2 relative">
                <input aria-label={`Nombre de la mascota ${i + 1}`} value={m.nombre} onChange={(e) => cambiar(i, { nombre: e.target.value })} placeholder="Nombre: Toby, Luna…" className={`${campo} bg-white`} data-scanner-ignore="true" />
                <Segmentos etiquetaAria="Especie" opciones={['Perro', 'Gato']} elegida={m.especie === 'gato' ? 1 : 0} onCambiar={(k) => cambiar(i, { especie: k ? 'gato' : 'perro' })} />
                <input aria-label={`Raza de la mascota ${i + 1}`} value={m.raza} onChange={(e) => cambiar(i, { raza: e.target.value })} placeholder="Raza (opcional)" className={`${campo} bg-white sm:col-span-2`} data-scanner-ignore="true" />
                {mascotas.length > 1 && (
                  <button type="button" title="Quitar esta mascota" onClick={() => setMascotas(mascotas.filter((_, k) => k !== i))} className="absolute -top-2 -right-2 w-7 h-7 rounded-full bg-white border border-[#ecedf2] text-[#d9534f] hover:bg-[#ffdad6] flex items-center justify-center cursor-pointer">
                    <span className="material-symbols-outlined text-base">close</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="flex gap-2">
          <button type="button" className={botonSuave} onClick={onCerrar}>
            Cancelar
          </button>
          <button type="submit" disabled={guardando} className={`${botonPrincipal} flex-1`}>
            <span className="material-symbols-outlined text-lg">{guardando ? 'progress_activity' : 'check'}</span>
            {guardando ? 'Guardando…' : repetido ? `Usar a ${repetido.nombre_completo.split(' ')[0]}` : 'Guardar cliente'}
          </button>
        </div>
      </form>
    </Ventana>
  );
};
