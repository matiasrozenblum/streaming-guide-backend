# Changelog

Todas las modificaciones importantes de este proyecto se documentarán en este archivo.

El formato está basado en [Keep a Changelog](https://keepachangelog.com/es/1.0.0/)
y este proyecto utiliza [SemVer](https://semver.org/lang/es/).

## [Unreleased]

### Changed

- **El zapeo cuenta como haber visto algo.** Entrar a un programa desde la grilla y cambiar de canal dentro del reproductor son la misma decision —elegir ver una cosa— y contabamos solo la primera: quien se quedaba adentro del reproductor zapeando entre cinco canales terminaba con un resumen que decia que vio uno. El evento ya se emitia; lo que faltaba era contarlo. Entra en las dos familias de metricas porque su destino puede ser un canal o un streamer, y cual de los dos lo dice el id de la fila. La notificacion mide lo mismo, para que a quien se le avisa sea exactamente quien va a encontrar algo al entrar.

- **El resumen ya no exige un minimo de reproducciones**: la unica regla es el calendario. Quien miro algo en un periodo publicado tiene sus placas, sea una reproduccion o cincuenta; antes hacian falta tres y a quien no llegaba se le mostraba un contador —"vas 1 de 3"— que ademas mentia de lunes a jueves, porque la semana en pantalla ya estaba cerrada y nada de lo que mirara podia cambiarla. `enough_data` pasa a significar lo que su nombre dice: que haya algo que mostrar. El campo `minimum_plays` se va de la respuesta.
- **El aviso conserva un umbral propio**, ahora llamado `MIN_PLAYS_FOR_NOTIFICATION`. No se ve en ninguna pantalla y hace falta por un motivo distinto: decirle a alguien que llego su resumen y depositarlo en una pantalla vacia es como se consigue que apague los avisos.

### Added

- **Push cuando el resumen se publica por primera vez**: viernes a las 18 para la semana y el anteultimo dia del mes a las 18 para el mes — las dos primeras publicaciones, no las tandas que las completan: un segundo y un tercer aviso por la misma semana serian ruido. Va **solo a la app**: la suscripcion nativa guarda el token de FCM en `endpoint` y deja las claves de web push en null, asi que un `p256dh` nulo es lo que separa un telefono de un navegador. Solo le llega a quien ya tiene de que leer —el mismo umbral y la misma metrica con que el resumen se habilita—, de modo que nadie recibe un aviso que lo manda a una pantalla que le dice que siga mirando. El payload lleva `data.type = recap`, que es lo que la app usa para abrir la seccion al tocarlo.
- **Dos interruptores para apagarlo**, en `GET` y `PATCH /users/me/recap-push`: semanal y mensual por separado, porque el mensual es mas espaciado y hay a quien le sirve quedarse solo con ese. Viven en el usuario y no en el dispositivo: un resumen es de una persona, no del telefono que tenga en la mano. Vienen encendidos, incluido para las cuentas que ya existian.
- **El aviso toma el rango del servicio que publica el resumen** en vez de recalcularlo. En el horario del cron las dos cuentas daban igual, pero un ensayo disparado otro dia anunciaba "lunes a hoy", que no es lo publicado — un miercoles habria anunciado una semana que todavia no abrio. Ahora pregunta, y de paso cuenta reproducciones sobre exactamente los mismos dias que el resumen muestra.
- **El disparo manual devuelve el texto que mando** (`title` y `body`), para poder leer un ensayo sin tener que mirar un telefono.
- **Disparo manual del aviso** (`POST /analytics/admin/recap-notification`), para no tener que esperar al viernes: corre el camino real de punta a punta —quien llega al minimo, quien lo quiere, que dispositivos son nativos—. **Por defecto le llega solo a quien lo dispara**; hay que pedir explicitamente `userId` para apuntar a otra cuenta o `everyone: true` para hacer lo que hace el cron. Un ensayo que le pushea a todo el padron no es un ensayo.

- **El resumen se publica por tandas en lugar de acumular en vivo**: la semana abre el **viernes a las 18** con lunes a viernes adentro, suma el sabado el **sabado a las 18** y cierra el **domingo a las 22** con la semana entera; el mes hace lo mismo en sus dos ultimos dias (anteultimo a las 18, ultimo a las 22). Todos los cortes son hora de Buenos Aires. Hasta que el periodo abre se devuelve el anterior completo, asi que nadie cae en una pantalla vacia por entrar un martes. El `to` del periodo acompania cada tanda —viernes "26 — 30 oct", sabado "26 — 31 oct", domingo "26 — 1 nov"— y como el sitio y la app arman ese texto desde `from` y `to`, las fechas se actualizan solas sin tocar el cliente. La grilla se sigue dibujando sobre el periodo completo: una semana publicada hasta el viernes conserva sus siete columnas y sabado y domingo se ven vacios, no faltantes.

- **La grilla del resumen pasa a la forma que dibujan las placas** (`grids` en `GET /analytics/me/recap`): antes devolvia canales por bandas de tres horas, que no es lo que muestra el diseno. Ahora la semana es 7 dias por 3 franjas (manana, tarde y noche) y el mes es un calendario de semanas por dias, con el relleno vacio del primer dia para que las columnas caigan bajo la letra correcta. Cada celda trae el canal que mas la ocupa —su color en pantalla— y una sola queda marcada como pico. Se devuelven tres vistas: la del periodo completo para las placas de ranking, la del programa mas visto y la del streamer mas visto, porque esas placas muestran solo lo suyo. La frase que va debajo (`peak_label`, por ejemplo "los miercoles a la manana") se calcula desde los slots y no desde la grilla, asi que el mes tambien nombra una franja aunque sus celdas sean dias enteros. Las horas anteriores a las 6 se pliegan en la noche: un play a las 3 de la manana pertenece a la noche anterior, y descartarlo haria que la grilla no cerrara con los totales.
- **La hora entra en el rollup de streamers** (`analytics_daily_user_streamer.hour`): el lado de programas ya la tenia en `analytics_daily_user_slot`, pero los streamers no, asi que su grilla no se podia construir mas que leyendo eventos crudos, que se podan a los 90 dias. La hora entra en la clave primaria en lugar de acompaniarla: dos aperturas del mismo streamer el mismo dia a distinta hora son filas distintas, y el ranking simplemente las suma.
- **El resumen ya sabe a que hora se vio cada cosa** (`analytics_daily_user_slot`): la hora solo existia en `analytics_event`, que se poda a los 90 dias, asi que un resumen anual nunca iba a poder mostrarla. El rollup nuevo la conserva por toda la historia retenida. La hora se guarda **cruda (0-23, hora argentina) y no en bloques**: el agrupado en bandas ocurre al leer, de modo que cambiar las bandas —o sumar la franja de 00 a 06 que el primer diseno dejo afuera— es un GROUP BY distinto y no una migracion. `channel_id` y `program_id` van los dos en la clave, asi que las mismas filas responden que canales a que horas y tambien que programas en esa franja; el grano fino se agrega al grueso con un SUM, al reves es imposible. El recap expone `grid` con las filas por canal, las celdas por banda y el conteo de casillas encendidas sobre el total. Las horas anteriores al inicio de la grilla se pliegan en la primera banda en lugar de descartarse: una reproduccion a las 3 de la manana sigue siendo una reproduccion, y perderla haria que la grilla no cerrara con los totales que tiene al lado.
- **El resumen por usuario ya puede rankear streamers** (`analytics_daily_user_streamer`): hasta ahora el recap tenia top de programas y de canales pero no de streamers, y no era una consulta que faltara sino la tabla. `analytics_daily_user` lleva `program_id` en la clave primaria y un streamer no tiene programa que poner ahi, asi que una fila compartida habria necesitado un nulo en una columna de clave. Se agrega una tabla paralela, que es la misma division que ya existe entre los rollups de programa, canal y streamer. Cuenta `streamer_service_click`, que es el evento con el que se abre un streamer: el reproductor de Twitch y Kick va embebido en el sitio, asi que es una reproduccion igual que la de un programa, solo que con otro nombre de evento. La clave foranea cascadea al borrar la cuenta por el mismo motivo que la otra tabla — `user_id` es parte de la clave y no se puede anular — de modo que la baja sigue cumpliendo lo que promete la politica de privacidad.

### Removed

### Fixed

- **Las señales 24/7 nunca se detectaban en vivo (TN)**: `search?eventType=live` devolvia 0 resultados para Todo Noticias mientras su transmision estaba al aire con 84k espectadores simultaneos. No era un filtro mal aplicado ni una restriccion regional: el video estaba **fuera del indice de busqueda del canal**, y una `search?order=date` sin `eventType` sobre sus 77k videos indexados tampoco lo devolvia. La causa es la antiguedad de la emision — abierta desde 2023-10-01, tres años sin cortar — que es como transmiten todas las señales de noticias. El fallback por uploads tampoco llegaba: el video se publico en 2023 y quedo ~20k posiciones abajo, pasado el tope que `playlistItems` pagina. Se agrega `channel.youtube_live_video_id`, que fija el videoId de la transmision permanente y se resuelve con `videos?id=` — el unico endpoint que la reporta correctamente, y de paso 1 unidad de cuota en lugar de las 100 que cuesta una busqueda, por lo que se consulta **antes** del search y no despues. El id se descubre solo a traves de la playlist **UULV** del canal — la lista autogenerada de transmisiones en vivo, hermana de la `UU` de uploads — que es el unico listado donde la API todavia devuelve una emision permanente: la de TN esta en la posicion 15 de su `UULV` mientras no aparece en search y queda ~20k entradas abajo en `UU`. Se verifico en TN, Luzu, Vorterix, Olga, Gelatina y Urbana Play, y en los seis el stream al aire estaba en la primera pagina, asi que alcanza con una. Cuesta 2 unidades de cuota (`playlistItems` + un `videos?id=` batcheado de hasta 50 ids) y corre solo cuando search y uploads quedaron sin resultado, con un cooldown de 10 minutos por handle. Se eligio la API por sobre leer el canonical de `youtube.com/@handle/live`: esa pagina expone el videoId, pero scrapearla desde una IP de datacenter invita interstitials de consentimiento y controles de bot, y ademas su canonical apunta a la **ultima** emision aunque el canal este offline, con lo cual no alcanza por si solo. El pin se revalida en cada ciclo y se vuelve a descubrir si el canal corta y reinicia la transmision.

---

## [1.48.1] - 2026-11-22

### Fixed

- **La frase del pico decía "los miércoles" en un resumen de una sola semana.** El plural es una afirmación sobre una costumbre, y una semana tiene un solo miércoles: prometía una rutina que los datos no podían mostrar. Ahora el número lo decide cuántas veces ese día efectivamente tuvo reproducciones, no el período: una semana da "el miércoles a la mañana" y un mes con cuatro miércoles sigue dando "los miércoles a la mañana". Contado y no deducido del período, porque un mes en el que se miró un solo miércoles tampoco es una rutina. El texto sale del backend en `peak_label`, así que el sitio y la placa que comparte la app lo toman de acá: no hay nada que tocar en los clientes.

---

## [1.51.0] - 2026-12-21

### Added

- **Embudo de Mi resumen**: `GET /analytics/recap-funnel?from&to&platform` (solo admin). Cuenta personas (la cuenta si hay sesión, el dispositivo si no) que abrieron Mi resumen, tenían resumen, interactuaron, intentaron compartir y compartieron. Cada paso es un subconjunto del anterior. Suma las aperturas (visitas web a `/mi-resumen` y la pantalla `Mi resumen` de la app, que llega como `$screen`) separadas en logueados y anónimos, la página sin sesión con el inicio y el final del registro, aperturas desde el push, cambios de período y desgloses por estado, resultado, destino de compartir y placa. Se calcula sobre `analytics_event`, así que no llega más atrás de los 90 días de retención; `retained_since` dice desde cuándo hay datos.

---

## [1.50.0] - 2026-12-21

### Added

- **Revertir una operación de visibilidad por canal**: `POST /programs/visibility/batches/:id/revert` acepta `{ channel_ids }` para deshacer solo esos canales; sin body revierte todo lo pendiente, como antes. Cada programa que cambia una operación queda en la tabla nueva `program_visibility_batch_item` con el canal al que pertenecía, y cada uno sabe si ya se revirtió. La operación queda revertida del todo recién cuando no le queda ningún canal pendiente. `400` si se pide un canal en el que la operación no cambió nada, `409` si ya estaba revertido.
- **`GET /programs/visibility/batches` suma el desglose por canal** (`channels: [{ channel_id, program_count, reverted_count, reverted_at }]`) y un `status` (`active`, `partial` o `reverted`). Los campos que ya existían no cambian.

### Changed

- **Las operaciones creadas con 1.49.0 se migran a items** usando el canal actual de cada programa, así también se pueden revertir por canal. Un programa borrado desde entonces queda sin canal y se revierte solo con "revertir todo".

---

## [1.49.0] - 2026-12-21

### Added

- **Ocultar y mostrar programas en bloque**, en `PATCH /programs/visibility` (solo admin): `{ is_visible, channel_ids?, program_ids? }`. Pensado para vaciar la grilla de algunos canales en las fiestas sin desactivar el canal, que sigue apareciendo pero sin programas, y sin entrar programa por programa. Solo toca los programas que cambian y, a diferencia de `PATCH /programs/:id`, no propaga a los vinculados por `link_group_id`: ocultar un canal no vacía otro que comparte programas.
- **Revertir una operación en bloque**: cada una queda registrada en la tabla nueva `program_visibility_batch` con los IDs que efectivamente cambiaron. `GET /programs/visibility/batches` lista las últimas 20 y `POST /programs/visibility/batches/:id/revert` las deshace. Revertir no reactiva programas que ya estaban ocultos antes, respeta los que se cambiaron a mano después y no se puede hacer dos veces (`409`).

---

## [1.48.0] - 2026-11-13

### Added

- **Push cuando el resumen se publica por primera vez**: viernes a las 18 para la semana y el anteultimo dia del mes a las 18 para el mes — las dos primeras publicaciones, no las tandas que las completan: un segundo y un tercer aviso por la misma semana serian ruido. Va **solo a la app**: la suscripcion nativa guarda el token de FCM en `endpoint` y deja las claves de web push en null, asi que un `p256dh` nulo es lo que separa un telefono de un navegador. Solo le llega a quien ya tiene de que leer —el mismo umbral y la misma metrica con que el resumen se habilita—, de modo que nadie recibe un aviso que lo manda a una pantalla que le dice que siga mirando. El payload lleva `data.type = recap`, que es lo que la app usa para abrir la seccion al tocarlo.
- **Dos interruptores para apagarlo**, en `GET` y `PATCH /users/me/recap-push`: semanal y mensual por separado, porque el mensual es mas espaciado y hay a quien le sirve quedarse solo con ese. Viven en el usuario y no en el dispositivo: un resumen es de una persona, no del telefono que tenga en la mano. Vienen encendidos, incluido para las cuentas que ya existian.
- **El aviso toma el rango del servicio que publica el resumen** en vez de recalcularlo. En el horario del cron las dos cuentas daban igual, pero un ensayo disparado otro dia anunciaba "lunes a hoy", que no es lo publicado — un miercoles habria anunciado una semana que todavia no abrio. Ahora pregunta, y de paso cuenta reproducciones sobre exactamente los mismos dias que el resumen muestra.
- **El disparo manual devuelve el texto que mando** (`title` y `body`), para poder leer un ensayo sin tener que mirar un telefono.
- **Disparo manual del aviso** (`POST /analytics/admin/recap-notification`), para no tener que esperar al viernes: corre el camino real de punta a punta —quien llega al minimo, quien lo quiere, que dispositivos son nativos—. **Por defecto le llega solo a quien lo dispara**; hay que pedir explicitamente `userId` para apuntar a otra cuenta o `everyone: true` para hacer lo que hace el cron. Un ensayo que le pushea a todo el padron no es un ensayo.

- **El resumen se publica por tandas en lugar de acumular en vivo**: la semana abre el **viernes a las 18** con lunes a viernes adentro, suma el sabado el **sabado a las 18** y cierra el **domingo a las 22** con la semana entera; el mes hace lo mismo en sus dos ultimos dias (anteultimo a las 18, ultimo a las 22). Todos los cortes son hora de Buenos Aires. Hasta que el periodo abre se devuelve el anterior completo, asi que nadie cae en una pantalla vacia por entrar un martes. El `to` del periodo acompania cada tanda —viernes "26 — 30 oct", sabado "26 — 31 oct", domingo "26 — 1 nov"— y como el sitio y la app arman ese texto desde `from` y `to`, las fechas se actualizan solas sin tocar el cliente. La grilla se sigue dibujando sobre el periodo completo: una semana publicada hasta el viernes conserva sus siete columnas y sabado y domingo se ven vacios, no faltantes.

- **La grilla del resumen pasa a la forma que dibujan las placas** (`grids` en `GET /analytics/me/recap`): antes devolvia canales por bandas de tres horas, que no es lo que muestra el diseno. Ahora la semana es 7 dias por 3 franjas (manana, tarde y noche) y el mes es un calendario de semanas por dias, con el relleno vacio del primer dia para que las columnas caigan bajo la letra correcta. Cada celda trae el canal que mas la ocupa —su color en pantalla— y una sola queda marcada como pico. Se devuelven tres vistas: la del periodo completo para las placas de ranking, la del programa mas visto y la del streamer mas visto, porque esas placas muestran solo lo suyo. La frase que va debajo (`peak_label`, por ejemplo "los miercoles a la manana") se calcula desde los slots y no desde la grilla, asi que el mes tambien nombra una franja aunque sus celdas sean dias enteros. Las horas anteriores a las 6 se pliegan en la noche: un play a las 3 de la manana pertenece a la noche anterior, y descartarlo haria que la grilla no cerrara con los totales.
- **La hora entra en el rollup de streamers** (`analytics_daily_user_streamer.hour`): el lado de programas ya la tenia en `analytics_daily_user_slot`, pero los streamers no, asi que su grilla no se podia construir mas que leyendo eventos crudos, que se podan a los 90 dias. La hora entra en la clave primaria en lugar de acompaniarla: dos aperturas del mismo streamer el mismo dia a distinta hora son filas distintas, y el ranking simplemente las suma.
- **El resumen ya sabe a que hora se vio cada cosa** (`analytics_daily_user_slot`): la hora solo existia en `analytics_event`, que se poda a los 90 dias, asi que un resumen anual nunca iba a poder mostrarla. El rollup nuevo la conserva por toda la historia retenida. La hora se guarda **cruda (0-23, hora argentina) y no en bloques**: el agrupado en bandas ocurre al leer, de modo que cambiar las bandas —o sumar la franja de 00 a 06 que el primer diseno dejo afuera— es un GROUP BY distinto y no una migracion. `channel_id` y `program_id` van los dos en la clave, asi que las mismas filas responden que canales a que horas y tambien que programas en esa franja; el grano fino se agrega al grueso con un SUM, al reves es imposible. El recap expone `grid` con las filas por canal, las celdas por banda y el conteo de casillas encendidas sobre el total. Las horas anteriores al inicio de la grilla se pliegan en la primera banda en lugar de descartarse: una reproduccion a las 3 de la manana sigue siendo una reproduccion, y perderla haria que la grilla no cerrara con los totales que tiene al lado.
- **El resumen por usuario ya puede rankear streamers** (`analytics_daily_user_streamer`): hasta ahora el recap tenia top de programas y de canales pero no de streamers, y no era una consulta que faltara sino la tabla. `analytics_daily_user` lleva `program_id` en la clave primaria y un streamer no tiene programa que poner ahi, asi que una fila compartida habria necesitado un nulo en una columna de clave. Se agrega una tabla paralela, que es la misma division que ya existe entre los rollups de programa, canal y streamer. Cuenta `streamer_service_click`, que es el evento con el que se abre un streamer: el reproductor de Twitch y Kick va embebido en el sitio, asi que es una reproduccion igual que la de un programa, solo que con otro nombre de evento. La clave foranea cascadea al borrar la cuenta por el mismo motivo que la otra tabla — `user_id` es parte de la clave y no se puede anular — de modo que la baja sigue cumpliendo lo que promete la politica de privacidad.

### Changed

- **El zapeo cuenta como haber visto algo.** Entrar a un programa desde la grilla y cambiar de canal dentro del reproductor son la misma decision —elegir ver una cosa— y contabamos solo la primera: quien se quedaba adentro del reproductor zapeando entre cinco canales terminaba con un resumen que decia que vio uno. El evento ya se emitia; lo que faltaba era contarlo. Entra en las dos familias de metricas porque su destino puede ser un canal o un streamer, y cual de los dos lo dice el id de la fila. La notificacion mide lo mismo, para que a quien se le avisa sea exactamente quien va a encontrar algo al entrar.

- **El resumen ya no exige un minimo de reproducciones**: la unica regla es el calendario. Quien miro algo en un periodo publicado tiene sus placas, sea una reproduccion o cincuenta; antes hacian falta tres y a quien no llegaba se le mostraba un contador —"vas 1 de 3"— que ademas mentia de lunes a jueves, porque la semana en pantalla ya estaba cerrada y nada de lo que mirara podia cambiarla. `enough_data` pasa a significar lo que su nombre dice: que haya algo que mostrar. El campo `minimum_plays` se va de la respuesta.
- **El aviso conserva un umbral propio**, ahora llamado `MIN_PLAYS_FOR_NOTIFICATION`. No se ve en ninguna pantalla y hace falta por un motivo distinto: decirle a alguien que llego su resumen y depositarlo en una pantalla vacia es como se consigue que apague los avisos.

---

## [1.45.0] - 2026-10-31

### Added

- **`POST /auth/check-code` valida un codigo de acceso sin consumirlo**: en olvide mi contrasena el codigo se validaba recien al enviar la contrasena nueva (`POST /users/reset-password`), asi que un codigo vencido o mal tipeado se descubria al final del flujo, despues de elegir y confirmar la contrasena. El endpoint nuevo permite chequearlo en su propio paso; `reset-password` lo sigue consumiendo igual que antes. Recibe `{ identifier, code }` y responde `{ valid: true }` o 400 con el mismo mensaje que el resto de los endpoints de codigo. No cambia ningun contrato existente.

### Changed

- **Los mails salen por Resend en lugar de SendGrid**: desde que las notificaciones a usuarios pasaron a push, el mail quedo solo para el codigo de acceso (registro y olvide mi contrasena), las alertas a admins (programa no encontrado, cambios del scraper) y los reportes de estadisticas con adjuntos, y no justificaba los USD 20 mensuales de SendGrid. `EmailService` envia ahora con el SDK de Resend (plan gratuito: 3.000 mails por mes, 100 por dia) cuando esta configurada `RESEND_API_KEY`, y sigue cayendo a SMTP si no lo esta o si Resend falla. Se usa la API HTTP y no el SMTP de Resend porque Railway bloquea el SMTP saliente fuera del plan Pro. El SDK de Resend no tira excepcion ante un error de la API sino que lo devuelve, asi que se convierte en excepcion a mano: sin eso un envio fallido pasaba por exitoso, sin fallback ni alerta en Sentry. Los remitentes (`noreply@`, `notifications@`, `hola@`), el reply-to y los headers se mantienen; las `categories` de SendGrid pasan a un tag `email_type`. La version texto plano del mail ahora se genera desde el HTML: la del codigo de acceso no incluia el codigo. El dominio se verifico en Resend con registros propios (`send`, `rsend`, `resend._domainkey`) que conviven con los de SendGrid hasta darlo de baja.

### Removed

- **`@sendgrid/mail` y el endpoint `POST /test-sendgrid`**: el endpoint era publico y disparaba llamadas a la API de SendGrid.

### Fixed

- **Los codigos de acceso se podian adivinar por fuerza bruta**: ni `verify-code` ni `reset-password` limitaban los intentos, y no hay rate limiting en el backend, asi que en los 5 minutos de vida de un codigo se podian probar tantos de los 900.000 posibles como la red permitiera — y un endpoint que valida sin consumir lo hacia todavia mas facil. `OtpService` ahora cuenta los intentos fallidos por email: al quinto el codigo se invalida y responde "Demasiados intentos. Pedi un codigo nuevo." El contador vence junto con el codigo y se reinicia al pedir uno nuevo. Aplica a login, registro y reset por igual, y se ajusta con `OTP_MAX_ATTEMPTS`.

- **El codigo de acceso quedaba escrito en los logs**: cada envio logueaba `OTP enviado a <email>: <codigo>`, asi que cualquiera con acceso a los logs podia entrar a cualquier cuenta mientras el codigo estuviera vigente. El log conserva el destinatario y el canal pero ya no el codigo.

---

## [1.44.2] - 2026-10-06

### Fixed

- **Las señales 24/7 nunca se detectaban en vivo (TN)**: `search?eventType=live` devolvia 0 resultados para Todo Noticias mientras su transmision estaba al aire con 84k espectadores simultaneos. No era un filtro mal aplicado ni una restriccion regional: el video estaba **fuera del indice de busqueda del canal**, y una `search?order=date` sin `eventType` sobre sus 77k videos indexados tampoco lo devolvia. La causa es la antiguedad de la emision — abierta desde 2023-10-01, tres años sin cortar — que es como transmiten todas las señales de noticias. El fallback por uploads tampoco llegaba: el video se publico en 2023 y quedo ~20k posiciones abajo, pasado el tope que `playlistItems` pagina. Se agrega `channel.youtube_live_video_id`, que fija el videoId de la transmision permanente y se resuelve con `videos?id=` — el unico endpoint que la reporta correctamente, y de paso 1 unidad de cuota en lugar de las 100 que cuesta una busqueda, por lo que se consulta **antes** del search y no despues. El id se descubre solo a traves de la playlist **UULV** del canal — la lista autogenerada de transmisiones en vivo, hermana de la `UU` de uploads — que es el unico listado donde la API todavia devuelve una emision permanente: la de TN esta en la posicion 15 de su `UULV` mientras no aparece en search y queda ~20k entradas abajo en `UU`. Se verifico en TN, Luzu, Vorterix, Olga, Gelatina y Urbana Play, y en los seis el stream al aire estaba en la primera pagina, asi que alcanza con una. Cuesta 2 unidades de cuota (`playlistItems` + un `videos?id=` batcheado de hasta 50 ids) y corre solo cuando search y uploads quedaron sin resultado, con un cooldown de 10 minutos por handle. Se eligio la API por sobre leer el canonical de `youtube.com/@handle/live`: esa pagina expone el videoId, pero scrapearla desde una IP de datacenter invita interstitials de consentimiento y controles de bot, y ademas su canonical apunta a la **ultima** emision aunque el canal este offline, con lo cual no alcanza por si solo. El pin se revalida en cada ciclo y se vuelve a descubrir si el canal corta y reinicia la transmision. Solo se fija si la emision lleva mas de 24h al aire (`liveStreamingDetails.actualStartTime`): el camino del pin cortocircuita el search, asi que pinear un stream por-programa haria que el canal dejara de devolver sus otras emisiones simultaneas y se saltease el matching por titulo que elige la correcta para el programa al aire. Contra datos reales los dos casos no se tocan — el stream de TN llevaba 26418 horas, mientras que todos los por-programa medidos (Luzu, Vorterix, Olga, Gelatina, Urbana Play) estaban entre 1.1 y 5.8 — asi que el corte de 24h los separa con muchisimo margen. El stream se devuelve igual aunque no se pinee: el descubrimiento sigue rescatando a cualquier canal cuyo search quede sin resultado, lo unico condicionado es la persistencia.

---

## [1.44.1] - 2026-09-22

### Added
- **`/health` expone metricas de heap y RSS del proceso**: investigando el uso de memoria del servicio en Railway (picos con correlacion horaria y un baseline de ~1.2 GB que sube en escalones y no baja) no habia forma de medir el proceso desde afuera. `GET /health` ahora agrega `process.memoryUsage()` y `v8.getHeapStatistics()` (`rssMb`, `heapUsedMb`, `heapTotalMb`, `externalMb`, `arrayBuffersMb`, `heapSizeLimitMb`, `heapUsedPercentOfLimit`, `uptimeSeconds`), que son las cifras que permiten separar un leak real de objetos JS — `heapUsed` alto y creciendo — de memoria simplemente reservada por V8 y nunca devuelta al OS — `heapUsed` bajo con `rss`/`heapTotal` altos — o de consumo off-heap por buffers de ioredis y HTTP. `heapSizeLimitMb` expone ademas el techo que V8 elige solo: sin `--max-old-space-size` lo deduce de la memoria que ve la VM y no de la asignada al contenedor, y no dispara GC mayor hasta acercarse a el. `status` y `timestamp` se mantienen en la raiz de la respuesta para no alterar lo que consume el healthcheck de Railway.
- **`/health` tambien expone la memoria del cgroup del contenedor** (`container.currentMb`, `limitMb`, `anonMb`, `fileMb`, `outsideNodeMb`): `process.memoryUsage().rss` mide unicamente el proceso Node, y un Chromium lanzado por Puppeteer es un proceso **hijo** — su memoria no aparece ahi pero si en la del contenedor, que es la que Railway grafica y factura. Sin los dos numeros juntos no hay forma de decidir si un escalon en el grafico es memoria de Node o de otra cosa. `outsideNodeMb` es la resta (memoria anonima del contenedor menos el rss de Node): si crece mientras el rss se mantiene, hay procesos hijos acumulandose. `fileMb` es page cache, reclamable por el kernel y por lo tanto irrelevante para un leak. Soporta cgroup v2 y v1, y devuelve todo `null` fuera de un contenedor.

### Fixed

- **La semana se adelantaba tres horas los domingos a la noche**: el periodo se anclaba con los getters UTC sobre `new Date()`, y a las 21:00 de Buenos Aires UTC ya esta en lunes, asi que el resumen saltaba a la semana siguiente antes de que la que estaba mostrando terminara. El ancla pasa a ser el reloj de pared de Buenos Aires.
- **El rollup nunca procesaba el dia en curso**, asi que lo que se veia hoy aparecia recien a las 03:15 del dia siguiente. Se suman dos corridas diarias del dia de hoy, 17:50 y 21:50, diez minutos antes de cada corte de publicacion: es tiempo de sobra para agregar un solo dia y evita que el corte le gane al job y cachee un resumen a medio construir. Las reproducciones de esos diez minutos entran en la corrida siguiente.

- **Las alertas de memoria median la maquina y no el proceso**: `ResourceMonitorService.getMemoryUsage()` calculaba el porcentaje como `(os.totalmem() - os.freemem()) / os.totalmem()`. Dentro de un contenedor esas dos funciones reportan la memoria del **host**, no la del cgroup ni la del proceso, asi que el numero no tenia ninguna relacion con lo que consume el servicio: los umbrales de 85% y 95% nunca dispararon una alerta aun con el backend estacionado en 1.2-1.5 GB en Railway. Ahora el porcentaje es `heapUsed / heap_size_limit` — el techo que V8 le impone al proceso y la unica razon por la que un proceso Node muere por OOM de heap — y el contexto que viaja a Sentry incluye `heap_used`, `heap_total`, `heap_limit`, `rss` y `external`. `rss` y `external` se reportan aparte a proposito: un RSS alto con el heap tranquilo es consumo off-heap (buffers de ioredis/HTTP, Chromium cuando corre un scraper) y no un leak de objetos JS, y distinguir esos dos casos es justamente lo que antes no se podia.
- **Los scrapers dejaban Chromium vivo ante cualquier excepcion**: los tres (`vorterix`, `urbana`, `gelatina`) cerraban el browser con un `await browser.close()` suelto como ultima linea del flujo. Si algo entre `getBrowser()` y esa linea tiraba — un selector que el sitio dejo de exponer, un timeout de navegacion, un hipo de red — la linea nunca se ejecutaba y el proceso de Chromium quedaba vivo hasta que muriera el proceso Node. Cada huerfano son cientos de MB que no aparecen en el heap de V8 ni en `process.memoryUsage().rss`, porque es un proceso hijo, pero si cuentan para la memoria del contenedor. Ahora los tres cierran en un `finally`, y el cierre pasa por `closeBrowserQuietly()`, que loguea y sigue si `close()` falla por si mismo: sin esa proteccion la excepcion del cierre reemplaza a la del scraping y se pierde la causa real. Agrava el riesgo que el cron semanal lanza los tres browsers en paralelo con `Promise.allSettled` y que hay endpoints (`/scrape/*`) para dispararlos a demanda.
- **Cambio de forma en `GET /health/resources`**: como consecuencia de lo anterior, el objeto `memory` deja de exponer `total`/`used`/`free` (memoria del host) y pasa a exponer `heapUsed`/`heapTotal`/`heapLimit`/`rss`/`external`. `percentage` se mantiene como clave pero ahora significa heap sobre el limite de V8. Es un endpoint de diagnostico, no lo consume ningun cliente.

---

## [1.47.0] - 2026-10-02

### Fixed

- **Dar de baja una cuenta no borraba todo el historial de esa persona**: `analytics_event` ya tenia FK con `ON DELETE SET NULL`, asi que sus eventos quedaban huerfanos correctamente, pero `analytics_daily_user` —la unica tabla de rollup con datos por persona— se creo **sin ninguna FK**, de modo que conservaba el `user_id` intacto tras la baja. La politica de privacidad promete lo contrario. Se agrega la constraint con `ON DELETE CASCADE`.
  - Es `CASCADE` y no `SET NULL` porque `user_id` forma parte de la PRIMARY KEY y una columna de clave no admite nulos: anonimizar ahi significa necesariamente borrar las filas.
  - Es ademas inocuo para los reportes: esa tabla solo alimenta el recap por usuario. Los rollups de programas, canales, streamers y totales se calculan por separado y no se tocan.
  - La migracion borra primero las filas cuyo usuario ya no existe, que son anteriores a la constraint y la bloquearian al crearse.
  - Verificado contra Postgres real: tras borrar un usuario quedan cero filas suyas en ambas tablas, las de otro usuario siguen intactas y el rollup agregado no cambia.

---

## [1.46.0] - 2026-09-09

### Added

- **Ranking de streamers (`GET /analytics/rankings/streamers`)**: los eventos de streamers (`streamer_service_click`, `streamer_subscribe`) ya viajaban con `streamer_id` en sus propiedades, pero `analytics_event` no tenia esa columna, asi que quedaban enterrados en el jsonb y no habia forma de rankearlos. Se promueve a columna con su FK e indice parcial, se suma la tabla de rollup `analytics_daily_streamer`, y el ranking devuelve el logo del streamer donde los otros devuelven el del canal. La metrica por defecto es `streamer_service_click` y no `click_youtube_live`: un streamer no tiene evento de click en vivo propio, la accion equivalente es salir hacia su canal de Twitch/Kick/YouTube.
- La ingesta acepta `streamer_id` o `streamer_name`, resolviendo el nombre contra el mismo mapa cacheado que ya usaban programas y canales.

---

## [1.45.0] - 2026-09-09

### Added

- **Pipeline propio de analiticas de comportamiento (`AnalyticsModule`)**: hasta ahora todo lo que hacian los usuarios se reportaba unicamente a herramientas de terceros — PostHog, Datadog RUM, GA4, Firebase y Clarity — y ninguna las guarda lo suficiente como para responder "como vino este programa a lo largo del año": Datadog RUM retiene un mes. El backend no tenia ni un solo evento de comportamiento; `StatisticsModule` reporta sobre el *estado* de la base (quien se registro, quien se suscribio), no sobre lo que la gente hace. Este modulo agrega el registro de primera mano, en tres piezas:
  - **Ingesta** (`POST /analytics/events`): batches de hasta 50 eventos, publico via `OptionalJwtAuthGuard` porque el trafico anonimo es la mayor parte y es justamente lo que miden los rankings. El `user_id` sale siempre del JWT y nunca del payload, asi que nadie puede imputar eventos a otra cuenta. Los eventos de admins se descartan, replicando el filtro que los clientes ya aplican. Las escrituras se bufferean en una lista de Redis y se drenan con un `INSERT` multi-row por minuto, para no gastar una conexion del pool compartido (max 35) por cada click; si Redis no responde se escribe directo, porque una caida de cache no deberia abrir un agujero en el historico. Responde `202` siempre: perder un evento es aceptable, hacer el producto mas lento para registrarlo no.
  - **Rollups diarios**: un cron a las 03:15 ART agrega los eventos crudos en `analytics_daily_program`, `analytics_daily_channel`, `analytics_daily_user` y `analytics_daily_totals`. Los crudos se podan a los 90 dias; los rollups son permanentes y son los que sostienen el historico. Cada rollup es un recalculo completo del dia con `UPSERT`, nunca un incremento, asi que reejecutar una noche fallida o backfillear tras cambiar la logica de agregacion no duplica nada. La ventana de recalculo es de 3 dias porque mobile encola eventos mientras esta en background y los manda en el siguiente arranque — recalcular solo "ayer" congelaba esos numeros permanentemente por debajo.
  - **APIs de lectura**: `/analytics/overview`, `/analytics/trends`, `/analytics/rankings/programs`, `/analytics/rankings/channels`, `/analytics/programs/:id/trend` y `/analytics/event-names`, todas restringidas a admin. Los rankings devuelven el logo y el color de marca del canal, de modo que un consumidor puede armar la imagen compartible con una sola llamada, e incluyen `previous_position` contra la ventana previa del mismo largo para que el ranking se lea como movimiento y no como foto fija.
- **`POST /analytics/rollup` (admin)**: recalcula los rollups diarios de un rango a demanda. El cron nocturno cubre la operacion normal, pero hay tres casos que lo necesitan: sembrar historia despues de un import masivo, re-derivar todo cuando cambia la logica de agregacion, y verificar un entorno recien desplegado sin esperar a las 03:15. Es seguro llamarlo repetidas veces porque cada dia es un recalculo completo con `UPSERT`. El rango esta acotado a 370 dias: cada dia son varias agregaciones de tabla completa y un rango sin limite retendria una conexion del pool el tiempo que tarde.
- **Recap personal estilo Wrapped (`GET /analytics/me/recap`)**: top 5 de programas, top 3 de canales, totales, dia favorito y comparacion con el periodo anterior, en ventanas semanal, mensual o anual. Lee solo de `analytics_daily_user`, asi que el recap sigue disponible por todo el historico retenido y no por los 90 dias de eventos crudos. El id de usuario viene del JWT y no hay parametro para sobreescribirlo: la unica cuenta que alguien puede leer es la propia. Debajo de 3 reproducciones devuelve `enough_data: false` para que el cliente muestre un estado vacio en vez de un Wrapped triste.

### Notes

- Los dias se agrupan en horario de Argentina, no UTC: un click a las 22:00 ART pertenece a esa noche, y agrupar por UTC lo empujaba al dia siguiente.
- La ingesta acepta tanto `program_id`/`channel_id` como `program_name`/`channel_name`, resolviendo los nombres contra un mapa cacheado. Las builds de mobile ya publicadas solo mandan nombres, y asi siguen alimentando los rankings sin necesidad de un release.

---

## [1.44.0] - 2026-09-06

### Performance

- **N+1 de DB y Redis al propagar panelistas a programas linkeados**: `ProgramsService.addPanelist` y `removePanelist` recorrian los programas del mismo `link_group_id` con un `save()` y un `del()` de Redis por iteracion, asi que agregar un panelista a un programa emitido en N canales disparaba N escrituras y N invalidaciones secuenciales. Se acumulan las entidades modificadas y se ejecuta un unico `save(array)` y un unico `del(keys)`. Efecto lateral: el batch corre en una sola transaccion, de modo que un fallo a mitad de camino ya no deja la mitad de los programas linkeados actualizados y la otra mitad no.
- **Push notifications de streamers en paralelo**: `StreamerSubscriptionService.notifySubscribers` mandaba cada push con `await` dentro de un triple loop (suscripciones → devices → push subscriptions), serializando una llamada de red por cada una. Cuando un streamer con muchos suscriptores arranca stream, el cron quedaba bloqueado el tiempo acumulado de todos los envios. Pasan a dispararse en paralelo con `Promise.allSettled`, cada una con su propio `try/catch` para que un endpoint caido no corte al resto — el mismo patron que `PushService.sendNotificationToDevices` ya usaba para las notificaciones de programas.

### Changed

- **`WeeklyOverridesService` deja de usar el cliente crudo de Redis**: tres metodos leian N claves armando `(this.redisService as any).client.pipeline()` a mano, con parseo de JSON propio y manejo de tuplas `[error, value]`. Pasan a `RedisService.mget<WeeklyOverride>()`, que ya hace exactamente eso con tipado real. Son 76 lineas menos y se elimina el cast a `any` que esquivaba el chequeo de tipos.

### Fixed

- **`removePanelist` invalidaba cache de programas que no habia tocado**: guardaba y borraba la clave `programs:<id>` de todos los programas del `link_group_id`, tuvieran o no al panelista que se estaba quitando. Ahora solo se persiste e invalida el que realmente cambio.
- **Un valor corrupto en Redis tumbaba un batch entero de lecturas**: `RedisService.mget` hacia `JSON.parse` dentro de un `map` sin proteccion, asi que una sola clave con contenido malformado hacia fallar la lectura completa y con ella la request. El codigo que usaba pipelines crudos atrapaba el error por clave y salteaba solo esa; al migrar a `mget` esa tolerancia se hubiera perdido. Ahora `mget` devuelve `null` para la clave rota y loguea un warning, que es lo que los callers ya interpretan como "no esta cacheado" para recalcular.

---

## [1.43.1] - 2026-08-23

### Fixed

- **El refresh de tokens siempre fallaba con 400, dejando la sesión rota a los 7 días**: el parser JSON de Express corre en modo `strict` por defecto, que solo acepta objetos y arrays en el nivel superior. Los clientes mobile llaman a `POST /auth/refresh` con body `null` (el refresh token viaja en el header `Authorization`, así que no hay nada que enviar), y ese body se rechazaba con `400 Unexpected token 'n', "null" is not valid JSON` **antes de llegar al handler**. Resultado: ningún access token podía renovarse nunca, y toda sesión quedaba inutilizable al vencer (7 días después del login). El parser ahora usa `strict: false` — `null` es JSON válido — lo que además arregla todas las versiones de la app ya publicadas sin necesidad de un release.
- **La grilla quedaba vacía para usuarios logueados con token vencido**: `OptionalJwtAuthGuard` rechazaba con 401 un token expirado o malformado, dejando al usuario autenticado en peor situación que al anónimo — este último cargaba la grilla sin problemas. Ahora degrada a anónimo y sirve igual la parte pública de la respuesta, perdiendo solo los campos personalizados (`subscribed`). Los endpoints que sí requieren usuario siguen usando `JwtAuthGuard`, que rechaza, así que los clientes se siguen enterando de que su token está vencido (`GET /users/me` corre en cada arranque) y el refresh se dispara normalmente.

---

## [1.43.0] - 2026-08-18

### Performance

- **N+1 al asignar panelistas en la creación bulk de programas**: `ProgramsService.createBulk` resolvía los panelistas con un `findOne` por id dentro de un `Promise.all`, así que crear un programa en N canales con M panelistas disparaba M queries independientes. Pasa a un único `find({ id: In(...) })`. De paso deduplica ids repetidos en el DTO y vuelve innecesario el `filter(Boolean)` posterior, porque `find` no devuelve huecos.
- **N+1 de Redis en el gating de configuración del cron de push**: `handleNotificationsCron` evaluaba `configService.canFetchLive(handle)` por cada handle único, y cada llamada emite sus propios `GET` de `youtube.fetch_enabled` y `youtube.fetch_override_holiday`. Se agrega `ConfigService.canFetchLiveBulk(handles)`, que batchea las lecturas cacheadas con `mget` y resuelve el feriado una sola vez para todo el lote. Ante cualquier cache miss delega en `canFetchLive(handle)`, de modo que la precedencia de fallback (por canal → global → DB) y el calentamiento del cache quedan exactamente como estaban. La lógica de feriado se extrae a `isHolidayToday()` para no quedar duplicada entre ambos caminos.

### Fixed

- **Faltaba el `await` en la revalidación de `ConfigService.set`**: era el único de los más de veinte call sites de `notifyAndRevalidate` del repo que no lo esperaba, así que al cambiar `holiday.custom_dates` la respuesta del endpoint podía volver antes de que el frontend se revalidara, y un rechazo quedaba como unhandled rejection. Afecta solo al backoffice.
- **Promesas flotantes y callbacks async en timers**: `main.ts`, `ConnectionPoolMonitorService`, `SchedulesService`, `YoutubeLiveService` y `YoutubeController` pasaban funciones `async` a `setTimeout`/`setInterval`/`setImmediate`, que descartan la promesa devuelta. Todos los cuerpos ya capturaban sus propios errores, así que el comportamiento no cambia, pero ahora el fire-and-forget es explícito y ningún rechazo puede escaparse sin handler.

### Changed

- **El linter queda en cero hallazgos y bloquea en CI**: `npm run lint` levantaba 3082 problemas (2728 errores y 354 warnings), suficiente ruido como para que nadie lo mirara y cada cambio nuevo sumara más. El 82% era la familia `no-unsafe-*`, que solo se elimina de verdad retipando los 71 servicios de `src/`: se apaga por configuración, coherente con el `no-explicit-any: off` que el proyecto ya tenía. `require-await`, `no-require-imports` y `unbound-method` (este último solo en specs) se apagan tras revisar caso por caso que son usos deliberados —`async` como contrato de interfaz, lazy imports para cortar dependencias circulares, mocks de jest—. Se mantienen en `error` las reglas que atrapan bugs reales: `no-floating-promises`, `no-misused-promises` y `no-unused-vars`. Se eliminan 60 imports muertos y se marcan con prefijo `_` las variables y parámetros que deben existir pero no se usan. Nuevo script `lint:ci` (sin `--fix`, `--max-warnings=0`) y job `lint` en el workflow de PRs, para que ningún cambio nuevo vuelva a acumular deuda.

## [1.42.0] - 2026-08-18

### Added

- **Programas especiales basados en un programa existente**: los weekly overrides de tipo `create` arman un programa virtual desde cero, así que una transmisión especial de un programa que ya existe perdía todo lo del original y el admin retipeaba nombre, imagen y playlist y volvía a elegir los panelistas a mano. Se agregan dos campos a `specialProgram`, ambos opcionales y guardados en Redis junto al resto del override (sin migración): `sourceProgramId`, el programa real en que se basa el especial, validado contra la DB al crear —tanto en el alta simple como en la bulk— para no dejar una referencia colgada que la resolución de push descartaría en silencio; y `style_override`, para que el especial se vea igual que el programa original en lugar de caer al estilo por defecto. El schedule virtual propaga los dos. El autocompletado que los llena vive en el backoffice (frontend 1.31.0); un especial creado sin elegir programa base sigue funcionando exactamente como antes.

### Fixed

- **Los programas especiales nunca disparaban notificaciones**: el cron de push filtra por `is_visible === true`, y el programa virtual que arma `applyWeeklyOverrides` no traía el campo, así que todos los especiales quedaban afuera. El resto del código chequea `!== false`, por eso el hueco solo se manifestaba acá. Ahora el virtual declara `is_visible: true` explícito —existen porque un admin los programó, no hay caso en que sean invisibles— y las suscripciones se resuelven por `sourceProgramId ?? program.id`, de modo que los suscriptos del programa original reciben la push de la transmisión especial. Un especial sin programa base sigue sin notificar: no hay programa en la DB al que alguien pueda estar suscripto.
- **Un especial al aire podía tumbar el cron de notificaciones entero**: el `program.id` de un programa virtual es el string `virtual_program_...`, y mandarlo dentro de `In(programIds)` contra la columna integer de suscripciones hace fallar la query completa, no solo esa fila. Hasta ahora estaba tapado por el filtro de `is_visible` que descartaba los especiales antes de llegar ahí; volverlos visibles lo habría destapado. Los schedules sin un id numérico que resolver se filtran antes de armar la query.
- **Push duplicada cuando un programa arranca en varios schedules a la vez**: su emisión regular más una transmisión especial basada en ella, o un mismo especial creado en varios canales, son schedules distintos que empiezan en el mismo minuto y resuelven al mismo programa. Se manda una sola notificación por (suscripción de push, programa).


## [1.41.0] - 2026-08-13

### Added

- **Verificación de propiedad del device en `POST /push/fcm/subscribe`** (modo report-only): el endpoint no tenía ningún guard, y como la fila de `devices` queda ligada a su usuario para siempre (el unsubscribe solo limpia el token), cualquiera con el `deviceId` podía volver a habilitar push para esa cuenta. Esto es lo que permitió que un mobile con la sesión ya muerta se re-suscribiera 0,7s después de desregistrarse y siguiera recibiendo notificaciones durante cinco días. Usa `OptionalJwtAuthGuard`: un device nunca reclamado sigue registrándose, pero uno con dueño no puede re-suscribirse anónimamente. Se despliega en modo report-only porque los builds de mobile anteriores a 1.0.17 no adjuntan el JWT a este endpoint; el warning registra el `X-App-Version` de cada rechazo potencial. Se activa con `PUSH_ENFORCE_DEVICE_OWNERSHIP=true` sin necesidad de redeploy.
- **Filtro global de excepciones que loguea todos los errores HTTP** con endpoint, status, `deviceId`, `userId` y versión de app. En el ciclo de vida de Nest los guards corren *antes* que los interceptors, así que `PerformanceInterceptor` nunca veía un rechazo de `JwtAuthGuard`: los 401, el fallo más común del sistema, no dejaban ningún rastro en producción.

### Fixed

- **Programas ocultos manejando la detección de live**: el cron de live status leía schedules con `findAll()` sin filtrar por visibilidad, así que un programa con `is_visible=false` podía ser elegido como programa actual y su nombre comparado contra el título del video en vivo del programa visible del mismo bloque, dando 0% de match y forzando validaciones repetidas. Los ocultos también se filtraban al cálculo de TTL de bloque / `blockEndTime`, a la escalación a not-found y al enriquecimiento on-demand. Se agrega `scheduleVisibility.util` aplicado en `LiveStatusBackgroundService`, `getCurrentBlockTTL`, `getCurrentProgramEndTime`, `syncLiveStatusCacheFromStreams` y `enrichSchedulesForChannel`. El backoffice no se ve afectado: usa sus propias queries.
- **Streams que nunca se detectaban como en vivo**: `search?eventType=live` puede devolver 0 items para un canal que está transmitiendo — el índice va atrasado respecto del inicio real de una emisión, y a veces directamente no devuelve una transmisión en curso. Eso escalaba el canal a not-found por el resto del bloque. Ahora el fallback por playlist de uploads corre siempre que search no encuentra nada y hay un programa visible al aire (no solo para `is_premiere`): `videos?part=snippet` sí las reporta como `liveBroadcastContent=live` y el camino cuesta ~4 unidades de quota contra 100 de un search.
- **Reintento efectivo mientras hay programa al aire**: la marca `videoIdNotFound` ahora vive 2 minutos en vez de 15 cuando hay un programa visible al aire, y conserva los 15 completos cuando no hay nada programado. Acortar solo el TTL del cache de estado no alcanzaba: `liveStatusByHandle` y `videoIdNotFound` son llaves distintas, y el ciclo de background consulta la marca *antes* de fetchear, así que la entrada de cache expiraba pero el reintento se cortocircuitaba igual y el intervalo real seguía siendo de 15 minutos. La cadencia de reintento quedó desacoplada de la escalera de escalación: un intento solo se cuenta cuando pasaron los 15 minutos originales, de modo que la escalación sigue requiriendo 3 intentos y ~30 minutos y no se dispara (ni manda mail) a los pocos minutos de arrancar un programa.

### Performance

- **Los reintentos de not-found ya no gastan un `search`**: reintentar cada 2 minutos con un search de 100 unidades habría llevado el costo de un bloque programado que nunca sale al aire de ~310 a ~1560 unidades de quota (5x), sin ningún guard diario que lo contenga (`canFetchLive` solo mira el flag de habilitación y los feriados). Dentro de la ventana de reintento ahora se saltea el search y se usa directamente la playlist de uploads (~4 unidades: 1 de `playlistItems` + hasta 3 de `videos`), lo que deja el mismo bloque en ~350 unidades conservando 5x más oportunidades de recuperación. El camino barato es además el más certero en este escenario: durante el incidente de Luzu TV el search devolvió `totalResults: 0` para una emisión que llevaba 49 minutos en vivo y estaba en la posición 0 de la playlist de uploads. Los intentos contados siguen ejecutando el search completo, porque una transmisión larga puede quedar fuera de los 3 uploads más recientes si se publican shorts después.

### Changed

- **`unsubscribeFCM` ahora loguea** el `deviceId` y la cantidad de suscripciones borradas. Es el único registro del lado servidor de que un cliente cerró su sesión, y su ausencia obligaba a inferir los logouts a partir de aritmética sobre los conteos del scheduler diario.
- Las notificaciones de streamers ya no loguean `device unknown`: se adjunta el device a la suscripción antes de enviar.


## [1.40.0] - 2026-07-29

### Added
- **Overtime — los programas siguen en vivo mientras la transmisión no corte**: `is_live` se decidía únicamente por la ventana horaria del schedule, así que un programa cargado de 13:00 a 15:00 pasaba a no-live a las 15:00 en punto aunque su stream siguiera al aire. El usuario que había cerrado el reproductor no tenía forma de volver: el bloque ofrecía "Ver en YouTube" en vez del vivo, y el canal desaparecía de la lista de zapping. Además el cron solo consultaba canales con un programa al aire, así que terminado el bloque nadie refrescaba el caché y expiraba.

  Ahora un programa se mantiene en vivo pasado su horario mientras el stream específico que tenía asignado siga transmitiendo, con un tope de 180 minutos, y deja de extenderse apenas otro programa toma el canal. Los programas en overtime exponen `live_overtime: true` junto a `is_live`, y su `stream_url` apunta a la transmisión en curso en lugar del link de canal o playlist guardado en el programa.

  - La validación usa `isVideoLive` (`videos.list`, 1 unidad de quota) y nunca el camino de refresh basado en `search.list`: la quota escasa es "Search Queries per day" (398/día), no "Queries per day" (50.000). Mandar los canales en overtime al refresh normal la habría agotado en una tarde.
  - Nuevo marcador Redis `lastLiveVideo:{handle}`, que sobrevive al TTL alineado al bloque — ese TTL expira justo cuando el overtime lo necesita — para que siempre haya un `videoId` que validar.
  - El overtime se keyea por `scheduleId` string, así que los programas especiales de weekly overrides (ids virtuales `virtual_<overrideId>`) quedan cubiertos.
  - Se notifica por SSE en las dos transiciones (inicio y fin) para que los clientes refresquen en segundos en vez de esperar hasta 5 minutos a su próximo poll. La notificación se escribe como objeto plano: `RedisService.set` ya serializa, y el doble encoding de los call sites viejos hace que el controller SSE la parsee de vuelta a string y colapse todas las notificaciones en el mismo id de dedup.

---

## [1.39.0] - 2026-07-25

### Added
- **`seen_features` en usuarios**: nueva columna `seen_features text[]` en la tabla `users` (migración `AddSeenFeaturesToUsers1783100000000`). Nuevo endpoint `POST /users/me/seen-features` (autenticado) que recibe `{ feature: string }` y agrega el feature a la lista del usuario sin duplicados. El campo se devuelve en `GET /users/me`. Permite que web y mobile sincronicen qué tooltips de onboarding ya vio el usuario entre dispositivos.

---

## [1.38.0] - 2026-07-09

### Changed

- **`subscribed` por JWT en lugar de `deviceId`**: los 4 endpoints de schedules (`GET /channels/with-schedules`, `/today`, `/today/v2`, `/week`) ahora determinan el campo `subscribed` usando el `userId` del JWT cuando el header `Authorization: Bearer <token>` está presente. Esto corrige el problema multi-device donde un usuario logueado en un nuevo dispositivo no veía sus suscripciones activas.
- Se agrega `OptionalJwtAuthGuard`: si hay JWT válido lo usa, si no hay continúa anónimamente, si el JWT es inválido/expirado devuelve 401.
- Se mantiene fallback legacy por `deviceId` query param para versiones antiguas del mobile que aún no envían JWT — el path legado solo se activa cuando no hay JWT presente.

## [1.37.0] - 2026-06-27

### Changed

- **Eliminación del pipeline V1 de enriquecimiento de schedules**: `getSchedulesWithOptimizedLiveStatus` y `enrichWithCachedLiveStatus` no tenían callers en producción (todo el tráfico usa V2 desde la migración). Se eliminaron ~950 líneas de código muerto junto con sus dependencias exclusivas (`getLiveStatusForChannels` en `LiveStatusBackgroundService`, `canFetchLiveBulk` en `ConfigService`, el spec file completo de V1).
- **`POST /programs/bulk` — optimización de query DB**: reemplaza N consultas `findOne` concurrentes por una sola query `WHERE id IN (...)`, reduciendo los round-trips a la base de datos de O(N) a O(1) al crear programas en múltiples canales.

## [1.36.1] - 2026-06-27

### Fixed

- **Login y registro rechazados en mobile**: el `ValidationPipe` con `forbidNonWhitelisted: true` devolvía 400 cuando el cliente mobile incluía `platform` y `appVersion` en el body de `/auth/login` y `/auth/register`. Se agregaron ambos campos como `@IsOptional()` en `LoginDto` y `RegisterDto` para aceptarlos sin romper compatibilidad con web.

## [1.36.0] - 2026-06-26

### Added

- **`GET /subscriptions` expone estado del programa**: la respuesta ahora incluye `program.is_visible` (booleano) y `program.has_active_schedules` (booleano), para que el frontend pueda identificar visualmente los programas suscriptos que ya no están activos en la grilla.

## [1.35.0] - 2026-06-26

### Fixed

- **Notificaciones de suscripciones sobre programas ocultos**: el cron de notificaciones enviaba alertas de "en 10 minutos comienza X" para programas con `is_visible = false`. El filtro de `dueSchedules` ahora excluye explícitamente los programas con `is_visible !== true`, evitando notificaciones sobre programas que ya no están activos en la grilla.

## [1.34.0] - 2026-06-24

### Fixed

- **Detección de conflictos en programas que cruzan medianoche**: la detección de horarios superpuestos comparaba `start_time`/`end_time` como strings, lo que fallaba cuando un programa especial cruza las 00:00 (ej. 23:00–00:30), ya que ese bloque se guarda con `end_time < start_time` bajo el mismo `day_of_week`. Ahora la comparación normaliza ambos horarios a minutos con wraparound antes de evaluar el solapamiento, igual que el resto del código (`timezone.util.ts`). También corrige `buildSmartSuggestion`, que tenía el mismo problema al sugerir un horario de reprogramación.
- **`POST /schedules/bulk` rechazaba todas las requests con 400**: `CreateBulkSchedulesDto.skipLinkPropagation` no tenía decoradores de `class-validator`. Con el `ValidationPipe` global (`whitelist` + `forbidNonWhitelisted`) y el target `ES2023` de TypeScript (semántica de class-fields tipo `define`), toda instancia del DTO incluía esa propiedad como `undefined` aunque no viniera en el body, y `class-validator` la rechazaba como propiedad desconocida. Esto rompía la creación de horarios en bulk para cualquier programa existente.

## [1.33.0] - 2026-06-23

### Added

- **Programas linkeados (`link_group_id`)**: nueva columna UUID en la entidad `program` que agrupa programas que se transmiten simultáneamente en distintos canales. Migración `AddLinkGroupIdToPrograms` incluida.
- **Propagación de overrides a programas linkeados**: al crear o actualizar un `weekly-override` (tipos `cancel`, `time_change`, `reschedule`) sobre un programa con `link_group_id`, el backend replica automáticamente el override a todos los programas del mismo grupo.
- **Detección automática de conflictos de grilla**: tras aplicar un override, se detectan los programas con horario superpuesto en los canales afectados y se devuelven como array `conflicts` en la respuesta de `POST /weekly-overrides` y `POST /weekly-overrides/bulk`.
- **`POST /weekly-overrides/resolve-conflicts`**: nuevo endpoint para aplicar resoluciones (`cancel`, `time_change`, `keep`) sobre los conflictos detectados.

### Fixed

- La detección de conflictos ahora se activa correctamente para overrides de tipo `create` y para el endpoint `POST /weekly-overrides/bulk`.
- Los programas con `is_visible = false` ya no se incluyen en la lista de conflictos detectados.

---

## [1.32.0] - 2026-06-20

### Added

- **`POST /programs/bulk`**: crea N programas independientes (uno por canal) en una sola llamada. Acepta `channel_ids: number[]`, todos los campos de `CreateProgramDto` y un array opcional de `schedules` que se replica para cada programa creado.
- **`POST /weekly-overrides/bulk`**: crea un programa especial (override tipo `create`) en múltiples canales simultáneamente. Acepta `channel_ids: number[]` más todos los campos del override; crea una clave Redis independiente por canal.
- Nuevo `CreateBulkProgramsDto` con validaciones `class-validator`.
- Nueva interfaz `BulkWeeklyOverrideDto` en `weekly-overrides.service`.

## [1.31.0] - 2026-06-16

### Performance

- **Consolidated N+1 and sequential I/O optimizations** across multiple services (PR #358):
  - `WeeklyOverridesService.cleanupExpiredOverrides`: expired keys now deleted in a single batch `del([...keys])` instead of a sequential loop — O(N) Redis round-trips → O(1).
  - `SchedulesService.enrichSchedules`: channel groups now enriched concurrently via `Promise.all` instead of sequentially.
  - `PushScheduler`: `canFetchLive` pre-fetched once for all unique channel handles before the notification loop (was N+1 per schedule); all push sends are now fired concurrently with `Promise.allSettled`.
  - `PushService.sendNotificationToDevices`: subscriptions now notified concurrently via `Promise.allSettled`.
  - `YoutubeLiveService.getBatchLiveStreams`: replaced N×3 sequential Redis `GET` calls with 3 parallel `MGET` commands at the start of the method; added `MAX_IN_FLIGHT=50` cap with auto-clear to prevent memory leaks; added 10-second timeout on all YouTube API axios calls with explicit `⏱️` warning logs on timeout.
  - `OptimizedSchedulesService.enrichWithCachedLiveStatus`: `canFetchLive` checks parallelized via `Promise.all`.
  - `YoutubeDiscoveryService.getChannelIdsFromLiveUrls`: API calls now batched in groups of 5 concurrently.
  - `WebhookSubscriptionService.verifyKickSubscriptions`: Kick API checks now processed in concurrent batches of 5 with inter-batch rate-limit delay.
  - `StreamerLiveStatusService`: default Redis TTL reduced from 7 days (604 800 s) to 24 hours (86 400 s) to prevent unbounded stale-entry accumulation.

- **`GET /channels/with-schedules`, `with-schedules/today` and `with-schedules/week` now use the batched live-status enrichment path (V2)** instead of the legacy per-handle sequential path: `ChannelsService.getChannelsWithSchedules` now calls `OptimizedSchedulesService.getSchedulesWithOptimizedLiveStatusV2` instead of the V1 method. V1 issued one sequential Redis `GET` per channel handle in both `LiveStatusBackgroundService.getLiveStatusForChannels` and `OptimizedSchedulesService.enrichWithCachedLiveStatus`'s `notFoundAttempts` lookup; V2 batches all of these into `MGET` calls. This is the same change that previously cut `today/v2`'s response time from ~7.5 s to ~600 ms, and was identified as the root cause of `week?live_status=true` taking 10+ seconds on first load. V2 has full functional parity with V1 (escalation, holiday overrides, time-window logic); the only behavioral difference is that V1 also opportunistically triggered an async YouTube fetch on stale cache, which V2 omits in favor of the existing 2-minute background cron.

### Fixed

- `POST /auth/login` no longer crashes with `Cannot read properties of undefined (reading 'toLowerCase')` on a malformed/empty request body. Added `LoginDto` with `class-validator` decorators (`@IsEmail`, `@IsNotEmpty`) so the global `ValidationPipe` now returns a proper 400 instead of a 500.

### Performance

- **Consolidated N+1 and sequential I/O optimizations** across multiple services (PR #358):
  - `WeeklyOverridesService.cleanupExpiredOverrides`: expired keys now deleted in a single batch `del([...keys])` instead of a sequential loop — O(N) Redis round-trips → O(1).
  - `SchedulesService.enrichSchedules`: channel groups now enriched concurrently via `Promise.all` instead of sequentially.
  - `PushScheduler`: `canFetchLive` pre-fetched once for all unique channel handles before the notification loop (was N+1 per schedule); all push sends are now fired concurrently with `Promise.allSettled`.
  - `PushService.sendNotificationToDevices`: subscriptions now notified concurrently via `Promise.allSettled`.
  - `YoutubeLiveService.getBatchLiveStreams`: replaced N×3 sequential Redis `GET` calls with 3 parallel `MGET` commands at the start of the method; added `MAX_IN_FLIGHT=50` cap with auto-clear to prevent memory leaks; added 10-second timeout on all YouTube API axios calls with explicit `⏱️` warning logs on timeout.
  - `OptimizedSchedulesService.enrichWithCachedLiveStatus`: `canFetchLive` checks parallelized via `Promise.all`.
  - `YoutubeDiscoveryService.getChannelIdsFromLiveUrls`: API calls now batched in groups of 5 concurrently.
  - `WebhookSubscriptionService.verifyKickSubscriptions`: Kick API checks now processed in concurrent batches of 5 with inter-batch rate-limit delay.
  - `StreamerLiveStatusService`: default Redis TTL reduced from 7 days (604 800 s) to 24 hours (86 400 s) to prevent unbounded stale-entry accumulation.

- **`GET /channels/with-schedules`, `with-schedules/today` and `with-schedules/week` now use the batched live-status enrichment path (V2)** instead of the legacy per-handle sequential path: `ChannelsService.getChannelsWithSchedules` now calls `OptimizedSchedulesService.getSchedulesWithOptimizedLiveStatusV2` instead of the V1 method. V1 issued one sequential Redis `GET` per channel handle in both `LiveStatusBackgroundService.getLiveStatusForChannels` and `OptimizedSchedulesService.enrichWithCachedLiveStatus`'s `notFoundAttempts` lookup; V2 batches all of these into `MGET` calls. This is the same change that previously cut `today/v2`'s response time from ~7.5 s to ~600 ms, and was identified as the root cause of `week?live_status=true` taking 10+ seconds on first load. V2 has full functional parity with V1 (escalation, holiday overrides, time-window logic); the only behavioral difference is that V1 also opportunistically triggered an async YouTube fetch on stale cache, which V2 omits in favor of the existing 2-minute background cron.

---

## [1.30.0] - 2026-06-11

### Performance

- **Backoffice mutations now respond significantly faster** across channels, programs, schedules, panelists and weekly overrides:
  - **Channel create/update**: YouTube channel ID discovery (`getChannelIdFromHandle`) moved to a background task — response drops from ~3–5 s to ~200 ms; `youtube_channel_id` is populated asynchronously within seconds.
  - **Channel mutations**: `ConfigService.set/remove` calls for `youtube.fetch_enabled` and `youtube.fetch_override_holiday` are now parallelized with `Promise.all`.
  - **Program delete with overrides**: `deleteOverridesForProgram` now uses a Redis pipeline batch GET + single batch DEL instead of N sequential round-trips — O(N) Redis calls → O(2).
  - **Schedule delete**: replaced stale `delByPattern('schedules:all:*')` (matched nothing, ran an unnecessary SCAN) with `del('schedules:week:complete')`, consistent with all other mutation methods.
  - **Cache warm debounce**: reduced from 2 000 ms to 0 ms. A `pendingWarm` flag ensures that if a warm is already running when another mutation arrives, a re-warm fires immediately after the current one finishes — bulk mutations still coalesce correctly.
  - **`programs.findAll()` / `programs.findOne()`**: now cached in Redis under `programs:all` / `programs:{id}` (TTL 5 min). Repeated backoffice list loads drop from ~1.5–2.6 s (DB with JOINs) to < 50 ms (Redis). Cache invalidated on every program mutation and on panelist association changes.

---

## [1.29.1] - 2026-06-11

### Added
- `isWarmingCache` flag in `SchedulesService.warmSchedulesCache()` to skip concurrent re-warm runs and prevent multiple simultaneous heavy `findAll()` queries during backoffice burst mutations.

### Fixed
- **Production incident (2026-06-10):** Cascading 504 Gateway Timeouts resolved with three targeted fixes:
  - `getBlockTTL`: cross-midnight programs (e.g. 23:00–00:30) now compute TTL against the next day when `blockEnd < currentTimeInMinutes`, eliminating the -82323s negative TTL that caused a 2-minute polling loop in the YouTube background service.
  - `warmSchedulesCache`: concurrent runs are now skipped via an `isWarmingCache` flag, preventing DB connection exhaustion during rapid backoffice mutations.
  - `revalidateInBackground`: each `fetch` call to the Vercel revalidation endpoint now has a 5-second `AbortController` timeout to prevent hanging connections.
- `is_premiere` added to `CreateProgramDto` and `UpdateProgramDto`: the field existed on the `Program` entity but was omitted from the DTOs, causing `PATCH /programs/:id` to return 400 Bad Request (ValidationPipe `forbidNonWhitelisted` rejected it).
- `is_premiere` now included in all program response mappings (`create`, `findAll`, `findOne`, `update`) — previously omitted, causing the backoffice to always show the "Es estreno" checkbox unchecked regardless of the stored value.

---

## [1.29.0] - 2026-06-10

### Added
- `is_premiere` boolean field on `Program` entity (default `false`). When enabled, the cron will use a `playlistItems` fallback to detect YouTube premieres (estrenos) that are not returned by `search?eventType=live`.
- `POST /channels/:id/fetch-premiere` endpoint: manually triggers the premiere fallback for all programs currently on-air on the given channel. Bypasses the `is_premiere` flag — intended for backoffice use. Clears not-found Redis flags before fetching and caches any found video ID.
- `is_premiere` support for special programs (weekly overrides of type `create`): the flag is stored in the override's `specialProgram` object and propagated to the virtual program used by the live-fetch flow.

### Fixed
- YouTube premieres (estrenos) are now detected as live streams when `is_premiere` is set on the program. The `search?eventType=live` API does not return premieres, but `videos?part=snippet` correctly reports them as `liveBroadcastContent=live`. The fallback checks the channel's 3 most recent uploads via `playlistItems` (1 quota unit vs 100 for a second search) and uses title-similarity matching to pick the best match when multiple premieres are live simultaneously.

---

## [1.28.1] - 2026-06-06

### Fixed
- Web frontend no longer receives split cross-midnight blocks: the backend now identifies frontend requests via the `Origin` header (matched against `FRONTEND_URL` env var) and returns unified blocks directly, without requiring any header change on the frontend side. Old mobile clients (no `X-App-Version` header or version < 1.0.9) continue to receive the split format for backward compatibility.

---

## [1.28.0] - 2026-06-04

### Fixed
- `is_live` detection for cross-midnight programs (e.g. 23:00–00:30): the time range check now correctly handles cases where `end_time < start_time`, using OR logic instead of AND. Also handles the day-boundary case where a program started the previous day and is still airing in the early hours of the next day.
- `getBlockTTL` utility now correctly detects the active program block for cross-midnight schedules, fixing inaccurate Redis cache TTLs for those programs.
- `live-status-background.service` now fetches previous-day schedules when in early morning hours, so cross-midnight programs from the previous day are included in the live status pre-fetch cycle.

### Added
- `TimezoneUtil.isTimeInRange(start, end, current)`: cross-midnight-aware time range helper used across all live-status computations.
- `TimezoneUtil.previousDayOfWeek()`: returns yesterday's day name in Argentina timezone.
- API versioning for cross-midnight schedule format on all `/channels/with-schedules*` endpoints: clients sending `X-App-Version >= 1.0.9` receive unified cross-midnight blocks (e.g. 23:00–01:00); older clients (no header or version < 1.0.9) receive the schedule split into two blocks at midnight for backward compatibility.

---

## [1.27.0] - 2026-05-31

### Added
- `GET /channels/with-schedules/week` now accepts an optional `weekStart=YYYY-MM-DD` query param to return schedules for a specific week instead of the current one
- Weekly overrides are filtered by the requested week's `weekStartDate`, so cancellations, time changes, and special programs are correctly applied for the target week
- Backwards compatible: omitting `weekStart` preserves existing behavior (current week)

---

## [1.26.1] - 2026-05-30

### Fixed
- Banner mutations (`create`, `update`, `remove`, `reorder`) now call `revalidateTags: ['banners']` instead of `revalidatePaths: ['/']`, preventing unnecessary invalidation of unrelated caches (schedules, categories, etc.)
- `NotifyAndRevalidateUtil` extended to accept `revalidateTags` option and send `{ tag, secret }` body to the revalidation endpoint

---

## [1.26.0] - 2026-05-24

### Added
- Monthly schedule recurrence: new `schedule_type` field (`weekly` | `monthly_weekday` | `monthly_dated`) on `Schedule` entity
- `monthly_weekday`: repeats on the Nth weekday of each month (e.g. first Thursday), via `week_number_in_month` (1–4, -1=last) + `day_of_week`
- `monthly_dated`: one-off occurrence on a specific calendar date via `specific_date` (YYYY-MM-DD); each date must be manually loaded in the backoffice
- Migration `1779630918547-AddMonthlyScheduleFields`: adds `schedule_type`, `week_number_in_month`, `specific_date` columns and makes `day_of_week` nullable
- `filterSchedulesByContext()` helper in `SchedulesService`: resolves which schedules apply for a given day/week across all three recurrence types
- `raw` flag on `GET /schedules`: when `raw=true`, skips `filterSchedulesByContext` so the backoffice always sees all schedules regardless of the current date

### Fixed
- Monthly schedules were disappearing from the backoffice after page refresh because `filterSchedulesByContext` excluded monthly entries that didn't fall in the current Mon–Sun window; `raw=true` now bypasses this filter entirely

---

## [1.25.0] - 2026-04-16

### Added
- `POST /channels/upload` endpoint to upload channel logo images to Supabase Storage (`channel-logos` bucket), returning `{ url: string }` (admin only, mirrors `/streamers/upload`)

---

## [1.24.10] - 2026-04-12

### Changed
- `RedisService.del` now accepts `string | string[]` enabling batch key deletion in a single Redis round-trip
- Replaced N+1 sequential `del()` calls with batched array calls in `ChannelsService`, `PanelistsService`, `WeeklyOverridesService`, and `YoutubeLiveService`
- Replaced N+1 sequential `get()` calls with single `mget()` in `YoutubeController` SSE polling loop
- Replaced N+1 sequential `get()` calls with single `mget()` in `StreamerLiveStatusService.getAllLiveStatuses`
- Replaced N+1 sequential `get()` calls with single `mget()` in `StreamersService.getWebhookStatus`
- Replaced per-banner sequential `save()` loop with single batch `save()` call in `BannersService.findAllActive`

---

## [1.24.9] - 2026-04-08

### Fixed
- Channels with invisible overlapping schedules are no longer incorrectly skipped during YouTube live fetch. The current-program lookup now excludes invisible programs so a visible concurrent program is correctly used.

## [1.24.8] - 2026-04-08

### Fixed
- Per-program live stream selection when a channel has multiple simultaneous live streams. Both concurrent programs now independently pick the best-matching stream via title similarity scoring instead of both receiving the same cached primary stream URL.
- Set TypeORM schema to `public` to fix `search_path` issue on Supabase staging.

## [1.24.7] - 2026-03-28

### Changed
- Replaced N+1 Redis GET calls with batched MGET in `getSubscriptionsForStreamer` and `renewExpiredKickSubscriptions`

## [1.24.6] - 2026-03-24

### Changed
- Streamer live status optimization

## [1.24.5] - 2026-03-23

### Added
- Added custom holidays

### Changed
- Fixed holiday calculation

## [1.24.4] - 2026-03-16

### Changed
- Several backoffice optimizations

## [1.24.3] - 2026-03-15

### Changed
- Fixed n+1 queries on reorder

## [1.24.2] - 2026-03-04

### Changed
- Now push notification text includes streaming service
- Push notification takes the user to the streamer live stream

## [1.24.1] - 2026-03-05

### Changed
- Now indicating which service the streamer is live on

## [1.24.0] - 2026-03-05

### Added
- Added support for native app
- Added email lowercase normalization

### Changed
- Major refactor to notifications, removing type, only push now.

## [1.23.0] - 2026-02-16

### Added
- Added native app support

## [1.22.1] - 2026-02-02

### Changed
- Changed similarity threshold from 80% to 70%

## [1.22.0] - 2026-01-31

### Fixed
- Fixed kick webhook not working

## [1.21.8] - 2026-01-31

### Added
- Added order for streamers

## [1.21.7] - 2026-01-30

### Added
- Added manual sync for streamers

## [1.21.6] - 2026-01-28

### Changed
- Fixed banner loading after a long time without refreshing

## [1.21.5] - 2026-01-21

### Added
- Added order for streamers

### Changed
- Made streamers and channels list draggable for reordering in backoffice

### Fixed
- Fixed SSE events being deleted when backoffice detected them

## [1.21.4] - 2026-01-17

### Changed
- Now we have two images for banners, web and mobile

## [1.21.3] - 2026-01-15

### Fixed
- Now filtering invisible programs and channels before attempting youtube fetch and escalating not found

## [1.21.2] - 2026-01-14

### Added
- Added upload banner logic
- Added fixed banner logic

## [1.21.1] - 2025-12-31

### Added
- Added is_visible field for program entities
- Added delete all schedules button on schedule dialog

## [1.21.0] - 2025-12-03

### Added
- Added banner logic

### Changed
- Now only reporting alerts to Sentry on productive environments

### Fixed
- Fixed not-found escalation logic in back-to-back cron

## [1.20.1] - 2025-11-25

### Added
- Added buttons to clear cache and modify youtube fetch configs from channel dialog

## [1.20.0] - 2025-11-23

### Added
- Added streamers CRUD logic
- Added streamers cache
- Added kick and twitch webhook and token integration with automatic refresh

## [1.19.1] - 2025-11-04

### Fixed
- Now back-to-back cron respects not-found escalation and reads not-found mark

## [1.19.0] - 2025-11-04

### Changed
- Changed the different emails sender address to user hola/noreply/notifications@laguiadelstreaming.com

## [1.18.2] - 2025-11-04

### Fixed
- Fixed dockerfile for scrapers regarding chromium install

## [1.18.1] - 2025-11-02

### Changed
- Programs escalated to not-found (after 3 failed attempts) now have is_live set to false, preventing the LIVE badge from appearing in the UI

## [1.18.0] - 2025-10-29

### Added
- Added title matching validation for programs and stored video ids
- Added config to enable or disable title matching by channel
- Added schedule endpoints by channel, program and day

## [1.17.0] - 2025-10-29

### Changed
- Unified liveStatus and liveStreams cache keys into one, merging the data structure.

## [1.16.7] - 2025-10-29

### Changed
- Replaced youtube channel id with handle on all cache keys for better readability

## [1.16.6] - 2025-10-28

### Added
- Added more SSE events

## [1.16.5] - 2025-10-28

### Changed
- Implemented logger instances in several files
- Reduced amount of logs to keep below railway consuming limit

## [1.16.4] - 2025-10-27

### Fixed
- Fixed live_status_changed SSE event name and several failing tests

## [1.16.3] - 2025-10-25

### Changed
- Changed special programs key generation to avoid collisions adding channel id and date

## [1.16.2] - 2025-10-25

### Added
- Added cache flushall endpoint for admin usage

### Changed
- Separated methods per cron type

### Fixed
- Fixed cache value data structure
- Fixed cache value double parsed as string
- Fixed not-found mark calculation

## [1.16.1] - 2025-10-23

### Changed
- Now not-found mark has attempt tracking and escalation
- When escalation happens, program is marked not-found as a whole and email is sent.
- Back-to-back cron now increments attempt counter for not-found programs (escalation after exactly 3 attempts instead of 4).
- Fixed missing notFoundAttempts cache entries - now all cron types consistently call handleNotFoundEscalation.
- Fixed additional missing notFoundAttempts cache entry in getLiveStreams method.
- **Program-Specific Attempt Tracking**: Changed notFoundAttempts TTL from fixed 24 hours to program-end TTL to prevent cross-program contamination and ensure each program has its own attempt history.
- **Fixed Back-to-Back Cron TTL Renewal Bug**: Back-to-back-fix cron was incorrectly renewing videoIdNotFound TTL instead of just incrementing attempt counter. Now it only increments attempts without setting new not-found flags.

## [1.16.0] - 2025-10-22

### Changed
- Multiple optimizations, as long as cache unifications

### Fixed
- Fixed programs not being able to be modified

## [1.15.0] - 2025-10-10

### Changed
- Now weekly overrides are created with the whole data needed

## [1.14.0] - 2025-10-10

### Changed
- Massive optimization changes to cache usage and database protection via locking and cache

### Removed
- Removed youtube api usage cache entries

## [1.13.1] - 2025-10-08

### Added
- Now categires can be hidden and reordered individually

### Fixed
- Fixed SSE

## [1.13.0] - 2025-10-06

### Added
- Added LiveStatusBackgroundService for optimized live status caching
- Added OptimizedSchedulesService for improved schedule fetching performance
- Added new optimized API endpoints: `/channels/with-schedules/today` and `/channels/with-schedules/week`
- Added strategic database indexes for improved query performance
- Added hybrid optimization system with background job processing every 2 minutes
- Added video ID validation with 15-minute cooldown to ensure freshness
- Added block-aware TTL calculation for accurate cache management
- Added comprehensive test coverage for new optimization services
- Added performance monitoring and logging with prefixes for better debugging

### Changed
- Optimized live status fetching with 99.9% performance improvement (15s → 0.02s)
- Reduced YouTube API quota usage by 93% through background processing
- Improved timezone handling with centralized utility functions
- Enhanced logging system with performance metrics and structured prefixes
- Updated ChannelsService to use OptimizedSchedulesService for better performance
- Modified live status parameter handling to support string-to-boolean conversion
- Improved cache invalidation strategy for CRUD operations on schedules

### Fixed
- Fixed timezone issues causing negative TTL errors
- Fixed video ID rotation detection for long-running streams
- Fixed block TTL calculation for back-to-back programs
- Fixed cache freshness validation for live video IDs

## [1.12.2] - 2025-10-06

### Fixed
- FIxed posthog bug
- Timezone debugging

## [1.12.1] - 2025-10-05

### Added
- Added youtube api usage metrics per channel

### Fixed
- Fixed cron not using batch fetch

## [1.12.0] - 2025-10-04

### Changed
- Mow batch fetching live youtubev video ids

## [1.11.0] - 2025-10-03

### Added
- Added categories for channels

## [1.10.3] - 2025-10-02

### Fixed
- Fixed title matching when only 1 live program
- Replaced SMTP with Sendgrid for email sending service

## [1.10.2] - 2025-10-01

### Fixed
- Fixed live stream storing and usage

## [1.10.1] - 2025-09-29

### Added
- Added background color and visibility on schedule only fields to channels

## [1.10.0] - 2025-09-27

### Added
- Added support for multiple live streams in parallel for one channel

## [1.9.1] - 2025-09-15

### Fixed
- Added negative TTL check and fallback

## [1.9.0] - 2025-08-25

### Added
- Now checking every minute for back-to-back programs and updating video id when changed

## [1.8.2] - 2025-08-23

### Added
- Added stream_url (playlist) to special programs

## [1.8.1] - 2025-08-19

### Fixed
- Fixed multiple emails being sent, 3 times each time

## [1.8.0] - 2025-08-19

### Added
- Now weekly overrides are modifiable

### Fixed
- Fixed weekly overrides expiration to aling with 00:00 monday bs as time
- Fixed cleanup process now running at 00:00 monday bs as time

## [1.7.7] - 2025-08-15

### Fixed
- Fixed performance alert test
- Fixed special programs logo mapping

## [1.7.6] - 2025-08-11

### Changed
- Made several changes to reports feature, adding by channel as well

### Fixed
- Fixed multiple device save oprations on sign up

## [1.7.5] - 2025-08-05

### Fixed
- Now not losing user role during social login

## [1.7.4] - 2025-08-04

### Fixed
- Removed reference to non existing table notification_preferences

## [1.7.3] - 2025-08-04

### Fixed
- Fixed is_live status
- Fixed caching mecahanism

## [1.7.2] - 2025-08-04

### Changed
- Optimized GET /channels/with-schedules

### Fixed
- Fixed social login response format

## [1.7.1] - 2025-08-03

### Changed
- Now users backoffice section has pagination

### Fixed
- Fixed gender charts not counting unknown

## [1.7.0] - 2025-08-03

### Added
- Added sentry integration for alerts
- Added performance monitoring
- Added several alerts for email, performance, errors, JWT, database errors

## [1.6.0] - 2025-07-29

### Added
- Added is_visible column to channel table

## [1.5.0] - 2025-07-26

### Added
- Added social sign up and login with google integration
- Added backend logic to complete incomplete user from social sign up

## [1.4.1] - 2025-07-11

### Fixed
- Fixed special programs live status not being calculated

## [1.4.0] - 2025-07-11

### Added
- Added Server Side Events to update frontend's client side for any change in any entity
- Added on-demand revalidation to update frontend's server side for any change in any entity

## [1.3.0] - 2025-06-29

### Added
- Added statistics logic
- Added integration with reports microservice

## [1.2.0] - 2025-06-22

### Added
- Added statistics backoffice logic
- Added devices and subscriptions to users backoffice logic

## [1.1.6] - 2025-06-21

### Added
- Added logic to bulk creat schedules
- Added logic to weekly override whole programs
- Added logic to add panelists to weekly overrides
- added statistics endpoints for users and subscriptions

## [1.1.5] - 2025-06-18

### Added
- Added new field style_override to program table in the database

## [1.1.4] - 2025-06-17

### Added
- Added new program weekly override type

## [1.1.3] - 2025-06-16

### Changed
- Refactored can fetch feature flag logic
- Now not notifying for channels that fetch is disabled

## [1.1.2] - 2025-06-15

### Changed
- Changed weekly updates cron execution time from 2 am to 11 pm on sundays

## [1.1.1] - 2025-06-14

### Changed
- Now updating user info on token refresh

## [1.1.0] - 2025-06-13

### Added
- Added weekly changes functionality for one-time changes for current and next week.
- Added clean cache endpoint for backoffice actions

### Removed
- Removed TypeORM logging in staging

## [1.0.5] - 2025-06-09

### Fixed
- Fixed subscription logic

## [1.0.4] - 2025-06-08

### Fixed
- Fixed formatting differences between DB and scrapers
- Unified scrapers proposed changes into only 1 email

## [1.0.3] - 2025-06-05

### Added
- Now returning channel order in get user subscriptions endpoint

### Changed
- Now get channel id endpoint is dynamic and reads from database

### Fixed
- Fixed back-to-back programs not updating cached video id

## [1.0.2] - 2025-06-04

### Fixed
- Now panelists are always ordered by id

## [1.0.1] - 2025-06-04

### Changed
- Changed session handling with refresh token
- Improved subscription email template

## [1.0.0] - 2025-06-02

### Changed
- Now signing user name and email to JWT

### Removed
- Removed token requirement for GET /channels/with-schedules since it is now public.
- Removed all logic related to legacy login and friends and family stage for the official launch

## [0.4.7] - 2025-06-01

### Added
- Added gender and birth date to jwt signing

## [0.4.6] - 2025-05-31

### Added
- Added gender and birth date fields to users table and sign up process

## [0.4.5] - 2025-05-31

### Added
- Added new gender and birthdate fields for users and signup process

## [0.4.4] - 2025-05-27

### Fixed
- Fixed push unsubscriptions

## [0.4.3] - 2025-05-27

### Fixed
- Fixed push subscriptions generation again

## [0.4.2] - 2025-05-26

### Fixed
- Fixed push subscriptions generation

## [0.4.1] - 2025-05-25

### Fixed
- Fixed scrapers and email template time formatting

## [0.4.0] - 2025-05-25

### Added
- Added program subscriptions for users with favorites section and email & push notifications

## [0.3.7] - 2025-05-25

### Changed
- Updated update-user.dto.ts to be able to update a user's role

## [0.3.6] - 2025-05-19

### Removed
- Removed youtube fetch counters from cache

## [0.3.5] - 2025-05-18

### Fixed
- Fixed patch users validations for empty strings

## [0.3.4] - 2025-05-18

### Added
- Added reset password feature in the login flow

## [0.3.3] - 2025-05-18

### Fixed
- Fixed user endpoints jwt guards and roles

## [0.3.2] - 2025-05-17

### Fixed
- Fixed jwt strategy

## [0.3.1] - 2025-05-16

### Added
- Added uses table DB migration

### Fixed
- Fixed backoffice login token role

## [0.3.0] - 2025-05-16

### Added
- Added users CRUD

### Changed
- Now F&F login endpoint is /auth/login/legacy and /auth/login is the regular users's login

## [0.2.16] - 2025-05-02

### Fixed
- Fixed cron not filtering for is_live before fetching youtube

## [0.2.15] - 2025-05-02

### Added
- Added several tests for new services

## [0.2.14] - 2025-05-01

### Changed
- Now is_live depends on youtube_fetch feature flags as well

## [0.2.13] - 2025-05-01

### Added
- Added feature flags for turning youtube fech on and off

## [0.2.12] - 2025-04-28

### Added
- Added stats endpoint

## [0.2.11] - 2025-04-28

### Changed
- Replaced channel streaming_url field for handle field

## [0.2.10] - 2025-04-28

### Fixed
- Now consulting if cached video id is live instead of private

## [0.2.9] - 2025-04-27

### Changed
- Improved live periodic fetch

## [0.2.8] - 2025-04-26

### Added
- Now cleaning schedules and panelists cache when creating, updating or deleting entites from the backoffice

## [0.2.7] - 2025-04-26

### Changed
- Now storing channel video if until the end of the live transmission.
- Cron will not execute fetch for specific channel if that channel has a video id cached.

## [0.2.6] - 2025-04-25

### Changed
- Now storing channel video id until end of day, updating it by cron or on-demand

### Removed
- Removed video id cache entry by program since it's no longer used

## [0.2.5] - 2025-04-24

### Changed
- Now using video id for all the channel's live stream without cuts

## [0.2.4] - 2025-04-22

### Added
- Added youtube fetch counters

## [0.2.3] - 2025-04-22

### Fixed
- Now storing failed fetches to youtube in cache to avoid re-fetching programs with no live stream.

## [0.2.2] - 2025-04-22

### Added
- Added on demand fetch when youtube video id is not found in cache.

### Changed
- Now fetching youtube every 1 hour, video id ttl updated to program duration.

## [0.2.1] - 2025-04-22

### Fixed
- Now not storing stream_url and video_id in schedules cache.

## [0.2.0] - 2025-04-22

### Changed
- Now using Redis Cache directly

## [0.1.20] - 2025-04-20

### Fixed
- Fixed youtube live cron

## [0.1.19] - 2025-04-20

### Changed
- Added new endpoints to better communicate with the frontend.

## [0.1.18] - 2025-04-20

### Fixed
- Fixed create schedule from proposed change

## [0.1.17] - 2025-04-20

### Fixed
- If a proposed change is to create a program, it is now created instead of updating nothing.

## [0.1.16] - 2025-04-20

### Added
- Now applying changes to tables when accepted

## [0.1.15] - 2025-04-20

### Changed
- Now scrapers dont directly modify the DB, instead they send an email with proposed changes.
- This proposed changes will then be accepted or rejected from the backoffice

### Fixed
- Fixed scrapers execution in Railway environment

## [0.1.14] - 2025-04-19

### Fixed
- Fixed JWT sign

## [0.1.13] - 2025-04-19

### Added
- Added update and delete functionality to configs

## [0.1.12] - 2025-04-19

### Changed
- Now Deletes cascade through relations

## [0.1.11] - 2025-04-18

### Added
- Added order column to channel table
- Now when creating a channel, order autoincrements by 1
- Added order to all channel endpoints's responses

### Changed
- Secured all controllers with JWT

## [0.1.10] - 2025-04-18

### Changed
- Renamed program column channelId to channel_id

### Fixed
- Now creating a program with channel id works as expected
- Now getting an existing program returns the channel id as well

## [0.1.9] - 2025-04-18

### Removed
- Removed program start_time and end_time fields

### Fixed
- Fixed youtube-live.service live program fetch

## [0.1.8] - 2025-04-18

### Fixed
- Fixed youtube api fetch, now caching response and fetching every 30 minutes for each live program

## [0.1.7] - 2025-04-17

### Added
- Added youtube live integration and stream url for live streamings

## [0.1.6] - 2025-04-15

### Fixed
- Fixed scrapers in railway environments
- Fixed program creation, description is now correctly handled as optional

## [0.1.5] - 2025-04-15

### Removed
- Removed pagination logic

### Fixed
- Fixed contract with frontend

## [0.1.4] - 2025-04-15

### Changed
- Improved loading time

## [0.1.3] - 2025-04-14

### Added
- Added logic to fetch program-panelist relations
- Added endpoint toclean cache for specific panelist

### Fixed
- Fixed panelists bio, now it is optional

## [0.1.1] - 2025-04-13

### Added
- Added login feature for backoffice

## [0.1.0] - 2025-04-06

### Added
- Added redis caché service for schedule GETs

### Removed
- Removed changelog modification from release script

## [0.0.9] - 2025-04-06

### Fixed
- Fixed cors and 502 errors in prod

## [0.0.8] - 2025-04-06

### Added
- Added coverage check to PRs

### Changed

### Removed

### Fixed
- Fixed failing tests

## [0.0.7] - 2025-04-06

### Changed
- Modified create-release.sh to update changelog accordingly

### Fixed
- Fixed scraper issue in prod

## [0.0.6] - 2025-04-06

### Added
- Added tests for all services and modules

## [0.0.5] - 2025-04-05

### Added
- Added changelog.
- Added pull request template.
- Added create-release script.

### Changed
- Modified .gitignore

## [0.0.4] - 2025-04-05

### Agregado
- Funcionalidad base del sitio con frontend en Next.js y backend en Nest.js.
- Scrapers de Luzu, Vorterix, Olga, Blender, Urbana, Gelatina, Bondi Live y La Casa Streaming.

## v0.0.6 - 2025-04-06

- Describe los cambios acá.


## v0.0.7 - 2025-04-06

- Describe los cambios acá.

