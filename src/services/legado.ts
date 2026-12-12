// Lectura de los datos que guardaba la versión anterior en localStorage (solo lectura: nunca se borran).
export const CLAVES_LEGADO = [
  'nuno_empleados_v2',
  'nuno_productos_clean',
  'nuno_categorias_v2',
  'nuno_clientes_clean',
  'nuno_mascotas_clean',
  'nuno_ventas_prod',
  'nuno_historial_turnos_prod',
  'nuno_turno_actual_prod',
  'nuno_movimientos_fiado_prod',
  'nuno_citas_prod',
  'nuno_auditoria_v2',
  'nuno_configuracion_v2',
  'nuno_unidades_medida_v1',
] as const;

export const leerLocalStorageLegado = (): Record<string, string> | null => {
  try {
    const crudo: Record<string, string> = {};
    for (const clave of CLAVES_LEGADO) {
      const valor = localStorage.getItem(clave);
      if (valor !== null) crudo[clave] = valor;
    }
    return Object.keys(crudo).length > 0 ? crudo : null;
  } catch {
    return null;
  }
};

const NOMBRES_AMIGABLES: Record<string, string> = {
  nuno_empleados_v2: 'empleados',
  nuno_productos_clean: 'productos',
  nuno_categorias_v2: 'categorías',
  nuno_clientes_clean: 'clientes',
  nuno_mascotas_clean: 'mascotas',
  nuno_ventas_prod: 'ventas',
  nuno_historial_turnos_prod: 'turnos de caja',
  nuno_turno_actual_prod: 'turno abierto',
  nuno_movimientos_fiado_prod: 'fiados',
  nuno_citas_prod: 'citas',
  nuno_auditoria_v2: 'historial de movimientos',
  nuno_configuracion_v2: 'ajustes',
  nuno_unidades_medida_v1: 'unidades de medida',
};

// Aviso para la persona cuando la migración no pudo pasar alguna parte (estaba dañada)
export const mensajeOmitidas = (omitidas: string[] | undefined): string | null => {
  if (!omitidas || omitidas.length === 0) return null;
  const nombres = omitidas.map((c) => NOMBRES_AMIGABLES[c] || c).join(', ');
  return (
    `No se pudieron pasar algunos datos de la versión anterior porque estaban dañados: ${nombres}.\n\n` +
    'Hay una copia completa en la carpeta de datos (archivo respaldo-migracion-….json). ' +
    'Guárdala y pide ayuda para recuperarlos.'
  );
};
