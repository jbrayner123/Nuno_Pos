# Cuadre del día, Dashboard y conexión con Nuno-Baños

Esta guía explica cómo se usa el cuadre de caja nuevo. Hace lo mismo que el Excel "cuadres", pero se llena casi solo.

## 1. Al abrir la caja

1. Pulsa **Abrir Caja** (arriba a la derecha).
2. Cuenta los billetes y monedas del cajón y escribe **cuántos hay de cada uno**.
3. La app suma y avisa si el total no da la base (**$160.000**). Si no da, igual puedes abrir: se guarda lo que contaste.

## 2. Durante el día

- Al cobrar ya existe **Datáfono**, solo o dentro del pago **Mixto** (efectivo + transferencia o datáfono).
- En **Fiados**, al registrar un abono, elige cómo pagó (efectivo, transferencia o datáfono).
- En **Cuadre del día** se anotan los **gastos** (detalle y valor) y los **pagos a proveedores** (caja menor o mayor y cómo se pagó).

## 3. Al cerrar la caja

1. Pulsa **Caja abierta** y después **Cerrar la caja**.
2. Cuenta **todo** el efectivo del cajón, con la base incluida, y escríbelo.
3. La app abre el **Cuadre del día**.

## 4. Cómo se calcula (igual que el Excel)

| Concepto | De dónde sale |
|---|---|
| Total del corte de caja | Ventas del día menos devoluciones (sale solo) |
| Total baños | Baños **terminados** en Nuno-Baños: precio más adicionales (sale solo) |
| Total de gastos | Gastos más proveedores de **caja menor pagados en efectivo** |
| **Restante** | Corte + baños − gastos |
| Efectivo | Lo contado − la base − los abonos de deudas viejas en efectivo |
| Transferencias y datáfono | Lo que registró la caja. Se puede corregir a mano (por ejemplo, si llegó por transferencia un baño) |
| Deben | Lo fiado ese día |
| **Total** | Efectivo + transferencias + datáfono + deben |
| **Diferencia** | Total − restante. **Debe dar 0** |

- Los **abonos** de deudas viejas no cuentan como venta del día. Se muestran aparte en "Pagos anteriores".
- Lo de **caja mayor**, lo pagado a **crédito** o por **transferencia** a proveedores solo se anota: no sale del cajón.

Pulsa **Guardar cuadre** para dejarlo en el historial.

## 5. Excel

El botón **Descargar Excel** (en el Cuadre o en el Dashboard) crea un archivo con cinco hojas:

1. **Cuadre del día**: el mismo formato del Excel de la tienda, con fórmulas.
2. **Dashboard**: totales y cinco gráficas de Excel (ingresos por día, cómo pagaron, categorías, gastos y diferencias).
3. **Historial**: un renglón por día.
4. **Por categoría**.
5. **Gastos y proveedores**.

## 6. Dashboard (solo administradoras)

Muestra ventas, baños, ingreso total, días que no cuadraron y gráficas. Al pasar el mouse sobre una barra se ve el valor exacto. Se puede elegir: últimos 7 días, últimos 30 días, este mes o el mes anterior.

## 7. Conectar Nuno-Baños (una sola vez)

1. En **Nuno-Baños**, crea una trabajadora para la caja, por ejemplo con el usuario `cajapos`.
2. En la app de caja, entra a **Administración** y busca "Conexión con Nuno-Baños".
3. En **Conectar una cuenta** escribe ese usuario y su contraseña y pulsa **Conectar**. La app prueba la cuenta antes de guardarla y sabe sola si es normal (queda como **cuenta de la caja**) o de administradora (queda como **cuenta de administradora**).
4. (Opcional) Conecta también la cuenta de una administradora de Nuno-Baños, por ejemplo `milena`.

Quién usa cada cuenta:

- Cuando en el POS entra un **cajero**, se usa la cuenta de la caja. Esa cuenta **no puede ser de administradora**: la app no la acepta.
- Cuando entra una **administradora**, se usa la cuenta de administradora. Si no hay una, usa la de la caja.

Ten en cuenta:

- Con la cuenta conectada, la **Agenda** del POS trabaja directo sobre Nuno-Baños (ver la sección 8).
- La contraseña se guarda **cifrada** en ese computador (`datos/banos-cuenta.json` y `datos/banos-cuenta-admin.json`) y **no** va en las copias de seguridad.
- Necesita internet. Sin conexión, el total de baños se escribe a mano en el cuadre.

## 8. Agenda conectada con Nuno-Baños

Cuando Nuno-Baños está conectado, la Agenda del POS y la de Nuno-Baños son **una sola**:

- Se ven las citas de Nuno-Baños (también las que se agendan desde el celular o la página web). Se actualiza sola cada 30 segundos.
- **Agendar cita** busca la mascota en Nuno-Baños por su nombre, el del dueño o el teléfono. Si no está, se guarda ahí como cliente nuevo.
- Varias mascotas se agendan una detrás de la otra, porque se baña una a la vez. La duración sale de la raza (o 1 hora).
- Si el horario se cruza con otro baño, la app avisa y deja **Agendar igual**.
- Al tocar una cita se puede pasar a **En baño** o **Listo**, cambiar día, hora o precio, o cancelarla con el motivo.
- Arriba aparece **Nuno-Baños** (conectada), **Sin conexión** (se ve lo último que se trajo) o **Solo este equipo** (sin cuenta: la Agenda guarda en el computador, como antes).
- Las citas viejas que solo estaban en el POS siguen ahí, marcadas **Solo POS**.

## Para quien programa

- Cálculo: `rust/nucleo/src/calculo/` (las pantallas lo piden desde `src/utils/cuadre.ts` y `historial.ts`). Pruebas en `src/utils/cuadre.test.ts`.
- Excel: el libro se arma en `src/utils/excelCuadre.ts` y se escribe en `rust/nucleo/src/xlsx.rs`, con gráficas nativas y sin librerías nuevas.
- Nuno-Baños: `rust/nucleo/src/banos.rs` entra con sesión de trabajadora y solo puede llamar las funciones de `RPC_PERMITIDAS` (las mismas que usa la app de Nuno-Baños: `get_appointments`, `search_pets`, `create_appointment`, `update_appointment`, `set_appointment_status`…). Si una llamada falla no se repite, salvo cuando venció la sesión, para no crear citas dobles. La traducción de citas está en `src/utils/agendaBanos.ts` y la pantalla en `src/components/agenda/`.
- Base de datos: `rust/nucleo/src/esquema.rs`, con las tablas `gastos`, `pagos_proveedor` y `cuadres`, y las columnas `turnos_caja.conteo_apertura` y `movimientos_fiado.metodo`. Las bases viejas se actualizan solas al abrir la app.
