# SIG-UTP · Revisión de velocidad (diciembre 2026)

Revisión pedida en la sección 9 de `docs/traspaso-diciembre-2026.md`. Regla: **sin cambiar el comportamiento ni perder datos**.

## Cómo se midió

- `tests/perf/medir.js`: Playwright en **computador** (1440×1000) y **teléfono** (Pixel 7 con la CPU 4× más lenta, gama media).
  Levanta la app y el simulador de Apps Script, y mide la carga inicial, «Hoy» con ausencias, asignar un reemplazo, «Otros» candidatos,
  Semana, Calendario, Horarios, la vista docente y la sincronización con la Hoja.
- **Datos:** `tests/perf/datos.js` genera datos **sintéticos** (sin datos del colegio) con el volumen de la Hoja real al 8-dic-2026:
  3.708 bloques, 884 ausencias, 780 eventos y 151 funcionarios (conteo leído de la Hoja, solo la columna `id`). El día medido tiene 13 ausencias
  con 33 tramos de clases sin cubrir.
- **Hoja real:** solo se leyó para contar filas. Antes se hizo un respaldo:
  «RESPALDO SIG-UTP antes de revisión de velocidad 2026-12-08» (id `1zmQLrPVw5gDTCzQli-i2xDPrkZceAl3DaijN-6HKIT8`). **No se escribió nada en la Hoja.**
- En Apps Script real cada llamada tiene además una latencia fija de ~1–2 s que aquí no existe. Por eso, para el servidor se informan las
  **celdas leídas y escritas** por petición, que es lo que encarece cada llamada.

## Resultados (mediana de 7 repeticiones; ms)

| Medición | PC antes | PC después | Teléfono antes | Teléfono después |
|---|---:|---:|---:|---:|
| Carga inicial (hasta ver «Hoy») | 87 | 61 | 385 | 241 |
| Volver a «Hoy» con 13 ausencias | 46 | 18 | 236 | 26 |
| Asignar un reemplazo (clic → «Hoy» redibujado) | 59 | 28 | 281 | 148 |
| Ver «Otros» candidatos | 101 | 86 | 216 | 114 |
| Semana | 5 | 5 | 16 | 13 |
| Calendario | 6 | 8 | 12 | 10 |
| Horarios | 8 | 9 | 18 | 12 |
| Horarios · sábana | 20 | 20 | 85 | 70 |
| Docente · Mi día | 8 | 6 | 34 | 15 |
| Docente · Mi semana | 7 | 5 | 30 | 15 |
| Docente · Pedir espacio | 8 | 7 | 27 | 19 |
| **Sincronización de fondo sin cambios** (cada 40 s) | 76 | 9 | **659** | **39** |
| Redibujos de la vista en esa sincronización | 2 | 0 | 2 | 0 |
| Descarga completa (cada 20 min / tras editar la Hoja a mano) | 215 | 79 | 1.374 | 285 |
| **Subir 1 reemplazo: celdas escritas en la Hoja** | 10.620 | **12** | 10.620 | **12** |
| Subir 1 reemplazo: celdas leídas | 10.632 | 10.632 | 10.632 | 10.632 |
| Descarga completa: celdas leídas | 76.831 | 76.831 | 76.831 | 76.831 |

Las diferencias de ±5 ms en Semana y Calendario son ruido: lo confirmó una comparación A/B con 11 repeticiones.

## Hipótesis de la sección 9: qué se confirmó

| Hipótesis | Resultado |
|---|---|
| `persist()` guarda la tabla completa en localStorage | **Descartada como cuello de botella:** asignar un reemplazo escribe ~206 KB en 1 ms (PC) y 3 ms (teléfono). No se tocó. |
| `candidatos()`, `afectados()`, `ausenciasDe()` recorren todo en cada redibujo | **Confirmada, la principal en el dispositivo.** En «Hoy», `candidatos` era el ~85 % del tiempo: por cada tramo recorría los 3.700 bloques, volvía a calcular los reemplazos del día y leía el JSON de la cobertura de las 884 ausencias (`conteoMes`). |
| `app.js` redibuja la vista con cada cambio y con cada sincronización de fondo | **Confirmada.** Cada sincronización (cada 40 s y al volver a la pestaña) redibujaba la vista dos veces aunque no llegara nada: ~0,6 s de pantalla congelada en un teléfono. |
| Descarga completa cada 20 min y `Code.gs` lee la pestaña entera | **Confirmada en parte.** Lo más caro era **escribir**: por un solo reemplazo se reescribía la pestaña entera (10.620 celdas). La lectura completa al descargar es necesaria por diseño (ver propuestas). |
| Peso de la primera carga y caché del service worker | **Menor.** La primera carga pesa ~300 KB sin comprimir (jsPDF y SheetJS se cargan solo al usarlos). Los módulos se pedían en dos vueltas de red. |

## Cambios aplicados (seguros: mismos resultados)

1. **Memoria de cálculos en `logic.js`.** Los resultados se guardan mientras los datos no cambien. `store.js` lleva un número de versión
   general y otro por tabla, que suben con cada `put`, `del`, `bulk` o sincronización. Hay índices de bloques por persona y día, por día y
   por curso o electivo, que solo se rehacen si cambian los bloques. También se recuerdan los usos del día, el conteo de reemplazos del mes,
   las ausencias por fecha, la cobertura ya leída (solo para consultar: `cob()` sigue entregando una copia nueva para editar), `tmin` y la
   clave de orden por apellido.
2. **La sincronización sin novedades no redibuja la vista.** Si no cambiaron los datos, el rol, la ficha, la cuenta ni la fecha, solo se
   actualizan el indicador de sincronización, el aviso de sesión y la pantalla de ingreso. Con eso tampoco se reordena la lista de nombres
   (`#dl-func`), salvo que cambie la nómina, ni se repite la revisión de salas duplicadas.
3. **`Code.gs` escribe solo las filas cambiadas**, agrupadas en tramos seguidos. Con más de 25 tramos dispersos (cargas masivas) escribe la
   tabla completa en una llamada, como antes. Además, las filas que nadie cambió ya no se reescriben con su valor mostrado.
4. **`modulepreload`** en `index.html` y `apps-script/index.html`: los siete módulos se piden a la vez (antes, después de que llegaba `app.js`).
   Versión del service worker `sigutp-v49`.

**Corrección menor incluida:** el índice de nombres (`funcDeNombre`) no se rehacía cuando se renombraba a una persona sin cambiar la
cantidad de fichas. Ahora se rehace con la versión de la nómina.

### Cómo se verificó que nada cambió

- `tests/perf/equivalencia.js`: compara **23.295 consultas** contra una referencia guardada con el código anterior: candidatos, tramos,
  afectados, conflictos, usos, conteos, resumen del día y cursos del período, para 30 fechas, 5 tramos y 27 cursos o electivos. Lo hace en tres
  estados: datos originales, después de asignar un reemplazo y después de editar un bloque y borrar una ausencia. Resultado: idénticas.
- `tests/perf/escritura.test.js`: la misma secuencia de cambios contra el `Code.gs` anterior y el nuevo. Incluye un reemplazo, filas seguidas
  y nuevas, un borrado, textos que parecen fórmulas (`=`, `+`, `@`), 75 cambios dispersos y la reserva de un docente. La planilla queda
  **idéntica celda por celda** y las respuestas son iguales.
- Suite existente con un libro unificado sintético, en la versión anterior y en la nueva: **mismo resultado en las 11 pruebas**.
  `reglas`, `permisos`, `semana`, `docente`, `gas` y `sync` pasan completas. `pie`, `ciclo`, `calendario`, `plan` y `features` esperan
  datos reales (nombres de la nómina, proyectos, Calendario Anual) y fallan igual en ambas versiones con datos sintéticos.
  **Falta correrlas con `BD.xlsx` y `SIG-UTP_Base_Unificada_2026.xlsx`** (no están en el repositorio por privacidad).

## Para que lleguen a la app en uso

- **App (JS/HTML):** se publica con GitHub Pages al llevar estos cambios a `main`.
- **`Code.gs` y la página `index` de Apps Script:** pegar las versiones nuevas y *Implementar → Administrar implementaciones → Editar →
  Nueva versión* (la misma URL). Antes, ejecutar `respaldarAhora()` desde el editor. Mientras no se publique, la app nueva funciona igual
  con el servidor anterior: solo no se obtiene el ahorro de escritura.

## Propuestas no aplicadas (ordenadas por impacto)

1. **Marcar las ediciones manuales fila por fila (activador `onEdit` instalable).** Hoy, cualquier edición directa en la Hoja hace que
   *todas* las apps descarguen todo (≈77.000 celdas leídas y ~1 MB por persona). Si un `onEdit` pusiera un `_rev` nuevo en la fila editada,
   bastaría con la sincronización normal. *Cambia cómo se detectan esos cambios; requiere probarlo con la Hoja real.*
2. **Alargar o eliminar la descarga completa cada 20 minutos al abrir.** Existe para cargas masivas hechas fuera de la app. Con la
   propuesta 1 podría pasar a una vez al día. *Cambia el comportamiento: decisión de UTP.*
3. **Lectura incremental en `Code.gs`:** cuando cambia una fila, el servidor lee la pestaña entera (10.632 celdas) para encontrar las filas
   nuevas. Podría leer solo las columnas `id` y `_rev` y después las filas cambiadas. El ahorro es incierto, porque Apps Script cobra por
   llamada además de por celda. Conviene medirlo en el despliegue real.
4. **Menos datos para docentes:** la primera descarga de un docente pesa ~760 KB (recibe todos los bloques y eventos). Se podría recortar a
   lo que usan Mi día, Mi semana y Pedir espacio. *Hay que revisar qué necesita cada vista antes de quitar datos.*
5. **Service worker «caché primero y actualizar en segundo plano»** (solo para la versión en GitHub Pages; la de Apps Script no usa
   service worker). Abriría al instante sin red lenta, pero las mejoras aparecerían una apertura más tarde. *Cambia el comportamiento.*
6. Lo que queda al asignar un reemplazo (~150 ms en teléfono) es recalcular los candidatos de los 33 tramos del día, porque cambió la
   cobertura. Se podría invalidar solo lo afectado, pero es más delicado y el beneficio ya es menor.

## Cómo repetir

```bash
node tests/perf/medir.js resultados.json             # mediciones (levanta sus propios servidores en :8775 y :8776)
python3 -m http.server 8775 &
node tests/perf/equivalencia.js guardar ref.json     # con el código anterior
node tests/perf/equivalencia.js comparar ref.json    # con el código nuevo
git worktree add /tmp/sigutp-anterior d5b5581
node tests/perf/escritura.test.js /tmp/sigutp-anterior
```
Variables: `PERFIL=computador|telefono`, `REP=n`, `SIN_NUBE=1`, `SIN_LOCAL=1`. Para simular crecimiento: `AUSENCIAS=1700` y `RESERVAS=2500`.
