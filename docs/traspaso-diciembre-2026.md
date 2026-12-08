# SIG-UTP · Traspaso del hilo de trabajo (diciembre 2026)

Resumen de lo revisado y hecho en este hilo, para seguir en la carpeta de trabajo real.
Repositorio: rama `main` (último commit de este hilo: `d5b5581`). Hoja de Google en uso: `18G7XKc5rfJYTVpZD4AOObVcXYrkpp-P_UabbJlSv1AE`.

## 1. Datos

- **Base actualizada** con los últimos Administrativos, Calendario Anual y Calendario Semanal, **solo agregando** (no se borró nada).
  Antes se hizo un respaldo: «RESPALDO SIG-UTP antes de actualizar con Administrativos 2026-12-04» (id `1f0KJxzAdxQo2Rg3K9tYcETLn_xwSajTeGVKIBSRatZg`).
  - 61 ausencias agregadas (`03_Ausencias_Reemplazos`, filas 825–885, ids `AU-imp…`).
  - 96 actividades agregadas (`02_Eventos_Calendario`, filas 685–780).
- **No aplicado** (queda para revisar a mano):
  - 8 actividades del anual que cambiaron de fecha o se eliminaron (p. ej. «Ceremonia de transición NT2» del 15 pasó al 18 de diciembre).
  - 3 títulos con cambios menores.
  - Entradas de administrativos del 25 de noviembre («No hay permiso…»).
  - Nombres sin asociar a la nómina (p. ej. Vaitiare León).
  - 9 jornadas distintas entre planillas.
  - Cambios en la matriz que trae el semanal.
- **Botón de carga** ahora dice «Actualizar / agregar a la base (.xlsx)»: agrega y actualiza por id y **nunca borra**. Para reemplazar la base completa se edita directo en la Hoja.

## 2. Ausencias y reemplazos

- **Un solo formulario «Registrar ausencia»** en Hoy, Licencias y parte diario, con ayuda según el motivo y aviso de ausencia duplicada.
- **Licencias: solo reemplazo completo** en su ficha (se cubre por bloques en Hoy / una persona todo el período / no requiere reemplazo). La asignación bloque a bloque quedó solo en **Hoy**.
- **PIE con el curso ya no aparece «ocupada»** al asignarla a ese mismo curso (antes la co-docencia contaba como ocupación).
- **Candidatos:** ya no se sugieren docentes ni profesionales que solo están en horas no lectivas. En **rojo** solo: docente cuyo curso no tiene clases, o PIE del curso en no lectivo o con otro curso. Orden: verde (PIE en el curso) → amarillo (PIE del curso en aula de recursos) → celeste (convivencia) → rojo.

## 3. Vista docente

- Al entrar, un docente ve directamente **Mi día** (antes, la primera vez veía «Hoy» de gestión).
- Pestañas: **Mi día, Mi semana, Pedir espacio, Permisos**.
- **Permisos:** día o ½ día administrativo u otro permiso. La app lista cada bloque de clases que deja y **exige material para cada uno** (indicaciones, archivo de hasta 10 MB o enlace). Los archivos van a la carpeta de Drive «SIG-UTP Materiales».
- **UTP** ve las solicitudes pendientes en Hoy y en Licencias; al aprobar se registra la ausencia y el material queda como nota de cada bloque (lo ve quien reemplaza).
- Servidor: tabla nueva `14_Solicitudes`; el docente solo crea, edita o retira las suyas mientras están pendientes y no puede aprobarlas.
- Administración abre la vista desde **Ajustes → Vista docente** («Ver como», «Abrir vista docente» y la opción de abrir la app en esa vista en un dispositivo).

## 4. Espacios

- **Horarios → Espacios → Ordenar:** arrastrar o usar flechas para dejar los espacios en el orden del recorrido de cada edificio, y anotar una ubicación corta. Columnas nuevas `orden` y `ubicacion` en `05_Espacios_Edificios`.

## 5. Modo revisión de datos (oculto)

- Se abre **tocando 5 veces el escudo**. Lista errores, cosas por revisar y datos por completar, con «Corregir» e «Ignorar».
- Con la base de prueba: actividades guardadas como clase sin curso («HORA LACTANCIA», «UTP», «Coord. 2ºCiclo», talleres), erratas («Planifcación», «Coalación»), cruces de horario, cursos sin profesor jefe, cumpleaños que no coinciden con la nómina.

## 6. Diseño y errores corregidos

- El botón «Vista docente» flotaba en la esquina superior izquierda (tomaba la clase CSS del arrastre).
- Íconos que faltaban (notas, documentos); enlaces clicables en las notas.
- Indicadores compactos en teléfono; barra «Ver como» ordenada; nombre correcto en el indicador de ausencias de Hoy.
- El servidor crea pestañas y columnas nuevas antes de escribir (no se pierden solicitudes ni el orden de espacios).

## 7. Pruebas

Pasan: `reglas`, `permisos`, `pie`, `ciclo`, `calendario`, `semana`, `docente`, `gas`, `sync` (ver «Pruebas» en el README).
No se corrieron: `plan.test.js` (necesita otra planilla de prueba) y `features.test.js` (ya fallaba antes de estos cambios, por los datos de prueba).

## 8. Pendiente

1. **Publicar una nueva versión del Apps Script** con el `apps-script/Code.gs` actual (Implementar → Administrar implementaciones → Editar → Nueva versión). Sin esto no funcionan las solicitudes de permiso, la subida de archivos ni el orden de espacios.
2. Revisar los puntos de datos «no aplicado» de la sección 1 (el modo revisión ayuda).
3. **Revisión de velocidad** (siguiente sección). *Hecha el 8-dic-2026: ver `docs/revision-velocidad-2026-12.md`. Al publicar la nueva versión del Apps Script (punto 1) pegar también la página `index` actualizada.*

## 9. Pedido para el próximo chat: revisión de velocidad

Copiar y pegar en el nuevo chat, abierto en la carpeta de trabajo real:

> Lee `docs/traspaso-diciembre-2026.md` y el README. La app SIG-UTP ya está en uso. Haz una **revisión de velocidad** sin cambiar el comportamiento ni perder datos:
> 1. Mide primero (Playwright con la base real o `SIG-UTP_Base_Unificada_2026.xlsx`, en computador y en teléfono): carga inicial, abrir «Hoy» con varias ausencias, asignar un reemplazo, abrir «Semana», «Horarios» y la vista docente, y el tiempo de sincronización con la Hoja.
> 2. Revisa estos posibles puntos lentos (son hipótesis, hay que confirmarlos con las mediciones):
>    - `store.js` `persist()` guarda la tabla completa en localStorage en cada cambio (p. ej. 3.400 bloques por un solo `put`).
>    - `logic.js` `candidatos()`, `afectados()` y `ausenciasDe()` recorren todos los bloques o ausencias en cada tramo y en cada redibujo de «Hoy»: índice por persona y día, o memoria por redibujo.
>    - `app.js` redibuja la vista completa con cada cambio y con cada sincronización de fondo.
>    - Descarga completa desde la Hoja cada 20 minutos y al detectar ediciones externas (`Code.gs` lee la pestaña entera aunque haya pocos cambios).
>    - Peso de la primera carga (fuentes, íconos, `vendor/`) y caché del service worker (`sw.js`).
> 3. Propón los cambios ordenados por impacto, aplica los seguros, vuelve a medir y deja las pruebas pasando. Antes de tocar la Hoja real, haz un respaldo.
