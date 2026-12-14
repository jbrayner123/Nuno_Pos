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
3. Escribe ese usuario y su contraseña y pulsa **Conectar**. La app prueba la cuenta antes de guardarla.

Ten en cuenta:

- La caja **solo lee** los baños. No cambia nada en Nuno-Baños.
- La contraseña se guarda **cifrada** en ese computador (`datos/banos-cuenta.json`) y **no** va en las copias de seguridad.
- Necesita internet. Sin conexión, el total de baños se escribe a mano en el cuadre.

## Para quien programa

- Cálculo: `src/utils/cuadre.ts`. Historial: `src/utils/historial.ts`. Pruebas en `src/utils/cuadre.test.ts`.
- Excel: el libro se arma en `src/utils/excelCuadre.ts` y se escribe en `electron/excel/xlsx.cjs`, con gráficas nativas y sin librerías nuevas.
- Nuno-Baños: `electron/banos.cjs` usa la función `get_appointments` de su Supabase, con sesión de trabajadora.
- Base de datos: versión 2 (`electron/db/esquema.cjs`), con las tablas `gastos`, `pagos_proveedor` y `cuadres`, y las columnas `turnos_caja.conteo_apertura` y `movimientos_fiado.metodo`. Las bases viejas se actualizan solas al abrir la app.
