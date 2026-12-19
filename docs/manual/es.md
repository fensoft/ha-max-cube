# MAX! Cube - Direct MQTT

[English](../../README.md) | [Français](fr.md) | [Español](es.md) | [Italiano](it.md) | [Deutsch](de.md)

<a id="who-am-i"></a>
## ¿Quién soy?

Llevo 14 años utilizando la calefacción MAX!. Todo empezó con una aplicación Node.js que desarrollé para conectar el Cube a [Jeedom](https://web.archive.org/web/20210304160344/https://forum.jeedom.com/viewtopic.php?f=133&t=11227). Después pasé a una [instalación Node-RED con MQTT y descubrimiento automático en Home Assistant](https://community.home-assistant.io/t/eq-3-max-integration/628530/52?u=fensoft), antes de utilizar **a-culfw** durante varios años.

<a id="the-project"></a>
## El proyecto

**MAX! Cube - Direct MQTT** es el siguiente paso de ese recorrido: reunir los controles cotidianos, la demanda de calefacción por habitación y las observaciones térmicas en Home Assistant, con un Cube que se comunica directamente mediante MQTT en la red local.

**Su calefacción MAX!, conectada y centralizada en Home Assistant.**

Consulte sus habitaciones, ajuste temperaturas, edite programas semanales y compruebe el estado de los dispositivos desde una misma interfaz, en el ordenador o en el móvil. El panel sigue el idioma de Home Assistant y admite 65 idiomas.

<a id="what-you-can-do"></a>
### Qué puede hacer

Además de los controles cotidianos, puede:

- **Seguir la demanda de calefacción de cada habitación**, a partir de las temperaturas y posiciones de válvula disponibles.
- **Controlar opcionalmente una salida de calefacción**, con una simulación para comprobar sus reglas antes de activar explícitamente la salida guardada.
- **Observar el comportamiento térmico de las habitaciones**: calentamiento, enfriamiento y aumento residual de temperatura a partir de mediciones históricas. Este aprendizaje es pasivo y nunca controla la calefacción.
- **Guardar y restaurar su configuración**, importar una copia MAX! compatible y consultar el diagnóstico del Cube.

<a id="how-it-works"></a>
### Cómo funciona

El firmware que se instala en el Cube está basado en **a-culfw**, con las adaptaciones de este proyecto para la comunicación MQTT directa mantenidas en [fensoft/a-culfw](https://github.com/fensoft/a-culfw). Sustituye el firmware eQ-3 original del Cube; no es el firmware del fabricante. Instalar la integración de Home Assistant mediante HACS no flashea por sí mismo el Cube.

El Cube se comunica directamente con su **broker MQTT local**. No hay un servicio de pasarela MAX! intermedio ni una conexión a la nube en la ruta de control. Eliminar ese servicio adicional mantiene los comandos en la red local y reduce la carga de software y las conexiones que mantener. Las condiciones de radio, los dispositivos en reposo y los límites de transmisión siguen determinando la rapidez de respuesta de un termostato.

```text
Termostatos, contactos y botones Eco MAX!
                  ↕ radio
          Cube con firmware MQTT
                  ↕ Ethernet
             Broker MQTT local
                  ↕
             Home Assistant
```

![Dispositivos agrupados por habitación, con temperaturas, apertura de válvula y batería](../images/native-devices.png)

*Las capturas de esta guía muestran el panel actual con dispositivos ficticios y direcciones de ejemplo; el texto de las capturas está en inglés.*

[Instalar](#install-in-home-assistant) · [Conectar](#connect-your-cube) · [Controles diarios](#devices) · [Programas](#weekly-schedules) · [Ajustes](#device-settings) · [Cube](#cube) · [Ayuda](#troubleshooting)

[Habitaciones](#rooms) · [Dispositivos](#devices) · [Calefacción](#room-heating-demand) · [Térmica](#passive-thermal-profiles) · [Copias de seguridad](#configuration-backups-and-manual-restoration)

<a id="before-you-start"></a>
## Antes de empezar

Necesita:

- **Home Assistant 2026.11 o posterior** y HACS / Marketplace.
- La **integración MQTT** de Home Assistant, conectada a un broker MQTT local como Mosquitto.
- Un MAX! Cube con el firmware MQTT complementario. Las instrucciones de actualización siguientes están destinadas a **Recovery**.
- La **dirección IPv4 de la LAN**, el puerto y las credenciales de su broker.

El Cube utiliza MQTT sin cifrar por Ethernet, normalmente en el **puerto 1883**. No admite TLS ni nombres de host para el broker. Home Assistant y el Cube deben usar el mismo broker, con el descubrimiento MQTT activado.

Si su Cube todavía utiliza el firmware original, siga primero las [instrucciones de instalación / migración a Recovery](https://github.com/fensoft/a-culfw/blob/v12.0.1/culfw/Devices/CUBe/RECOVERY.md#migration-and-hardware-status). Instalar esta integración no sustituye el firmware del Cube. Puede instalar el panel antes de que el Cube esté listo.

<a id="before-the-first-flash-save-your-max-configuration"></a>
### Antes del primer flasheo: guarde su configuración MAX

**Antes de usar J1 o borrar la memoria, utilice [MAX! home automation de Dmitry Kazakov](https://www.dmitry-kazakov.de/ada/max_home_automation.htm) mientras todavía funcione el firmware original.**

1. Abra la herramienta en la LAN del Cube; seleccione su Cube o añada su IP manualmente.
2. Espere a que se carguen las habitaciones, los dispositivos, los programas semanales y los ajustes.
3. Elija **Save configuration** y guarde el archivo **`.max`** exportado en su ordenador.
4. Cierre la herramienta antes de flashear. Tras la migración, previsualice el archivo en **Copias de seguridad → Importar copia de seguridad (.max)**; la restauración sigue siendo una acción independiente que debe revisar.

Esta exportación de configuración no es el firmware original ni un volcado completo de la memoria flash.

<a id="install-in-home-assistant"></a>
## Instalar en Home Assistant

[![Añadir MAX! Cube a Home Assistant Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=fensoft&repository=ha-max-cube&category=integration)

**MAX! Cube - Direct MQTT está incluido en el catálogo predeterminado de HACS / Marketplace. No hace falta añadir un repositorio personalizado.** HACS / Marketplace debe estar instalado previamente en Home Assistant.

1. Abra **HACS / Marketplace** en Home Assistant y busque **MAX! Cube**, o pulse el botón anterior y elija su instancia de Home Assistant.
2. Abra **MAX! Cube - Direct MQTT** de **fensoft** (categoría **Integración**) y descargue la última versión estable.
3. **Reinicie Home Assistant.**
4. Abra **MAX! Cube** en la barra lateral cuando terminen el arranque y el descubrimiento MQTT.

Si el botón no funciona, utilice directamente la búsqueda del Marketplace. Instale la **Integración**, no un recurso del panel de control ni una aplicación/complemento de Home Assistant.

Si falta la entrada de la barra lateral, vaya a **Ajustes → Dispositivos y servicios → Añadir integración → MAX! Cube**. No hay campos de configuración: el panel utiliza la conexión MQTT existente de Home Assistant y la sesión iniciada.

No necesita configurar YAML del panel de control, recursos JavaScript ni identificadores de entidad.

<a id="connect-your-cube"></a>
## Conectar su Cube

¿Ya está conectado por MQTT? Sus dispositivos descubiertos deberían aparecer automáticamente. Continúe con [Dispositivos](#devices).

Para introducir o cambiar los ajustes del broker del Cube:

1. Abra **Cube → Instalar firmware**.
2. Seleccione **Solo configuración MQTT** y luego **Continuar**.
3. El panel busca Cubes compatibles en la subred local de Home Assistant. Elija el Cube de la lista; se verifica su dirección MAC antes de enviar los ajustes. Si hay varios resultados, debe elegir uno explícitamente.
4. Cree una **cuenta MQTT exclusiva para este Cube** en el mismo broker que utiliza Home Assistant. Con la aplicación oficial Mosquitto broker, cree un usuario no administrador en **Ajustes → Personas → Usuarios** (active el modo avanzado en su perfil si no aparece Usuarios). Con un broker externo, cree la cuenta con sus herramientas de administración y autorice los temas que utiliza el Cube, incluidos `max/#` y `homeassistant/#`. Consulte las opciones de autenticación en la [documentación de la aplicación Mosquitto](https://github.com/home-assistant/addons/blob/master/mosquitto/DOCS.md).
5. Introduzca la **dirección IPv4 de la LAN** accesible del broker, el puerto (normalmente **1883**) y el nombre de usuario y la contraseña de la cuenta exclusiva. Si Mosquitto se ejecuta en el equipo de HA, utilice la dirección LAN de ese equipo, no `localhost` ni `core-mosquitto`. El Cube admite MQTT por TCP sin cifrar, no TLS, WebSockets ni nombres de host del broker. La integración no lee ni copia las credenciales MQTT almacenadas en Home Assistant.
6. Elija **Guardar ajustes MQTT en el Cube** y continúe a **Verificar**. Espere un informe MQTT reciente del mismo Cube antes de finalizar.

La configuración MQTT utiliza **solo Ethernet** y funciona a través de Home Assistant desde cualquier navegador. No hay selector de puerto serie. La instalación del firmware por USB y las descargas UF2 firmadas siguen disponibles por separado.

**Si el descubrimiento no encuentra nada:** abra **Introducir dirección manualmente**, indique la dirección IPv4 de la LAN del Cube y el puerto de consola (normalmente **2323**) y elija **Cargar ajustes**. La búsqueda comprueba los informes conocidos de Cubes y hasta 256 direcciones de las redes IPv4 locales habilitadas en HA. No descubre dispositivos en todas las VLAN ni analiza una red grande entera.

**Antes de guardar:** introduzca las credenciales de la cuenta del Cube, incluso si solo sustituye la dirección o el puerto del broker. Dejar vacíos el usuario y la contraseña borra las credenciales guardadas; no las conserva. Cargar los ajustes del Cube no permite recuperar sus valores y deja intactas las credenciales introducidas. Si cambia la contraseña de la cuenta del Cube, repita la configuración con las nuevas credenciales.

Los Cubes ya conectados siguen funcionando sin reconfiguración. Si anteriormente copió las credenciales MQTT de Home Assistant a un Cube, recomendamos crear una cuenta exclusiva para el Cube y aplicarla mediante este proceso. No se realiza ninguna migración ni cambio de credenciales automáticamente.

Guardar confirma que el Cube ha almacenado los ajustes. La verificación final confirma su conexión MQTT activa. No se envían ajustes durante el descubrimiento ni la identificación.

![Cube descubierto y configuración MQTT manual con una cuenta exclusiva para el Cube](../images/mqtt-setup.png)

<a id="rooms"></a>
## Habitaciones

El panel se abre en **Habitaciones**: un widget compacto por habitación, con cada dispositivo en una línea pulsable. Los encabezados muestran las temperaturas/consignas conocidas y la demanda nativa de la habitación (lo desconocido permanece no disponible). Pulse un dispositivo para abrir sus controles y ajustes habituales. Los dispositivos sin asignar permanecen agrupados; **Dispositivos** conserva las tarjetas de equipo detalladas.

![Widgets compactos de habitaciones con una línea por dispositivo](../images/native-rooms.png)

El panel tiene siete pestañas: **Habitaciones**, **Dispositivos**, **Calefacción**, **Térmico**, **Copias de seguridad**, **Cube** y **Diagnóstico**. Calefacción agrupa la demanda de las habitaciones y Decisión; Térmico contiene perfiles pasivos; Copias de seguridad contiene instantáneas JSON/restauración e importación heredada de `.max`. La navegación fija se desplaza horizontalmente en móviles. Cambiar de pestaña conserva los borradores sin guardar y la posición de desplazamiento de cada pestaña. Los enlaces antiguos `/overview` redirigen a Diagnóstico y `/maintenance` a Cube.

<a id="devices"></a>
## Dispositivos

**Dispositivos** muestra las tarjetas detalladas de los equipos, con la temperatura informada y la consigna, el modo, la batería, la señal, la apertura de válvula cuando está disponible y el tiempo desde el último informe.

- Busque por nombre, habitación, número de serie o dirección de radio.
- Seleccione **Requiere atención** para ver baterías bajas, dispositivos no disponibles o errores informados.
- Use **Organizar habitaciones** para reordenarlas o pulse el encabezado de una habitación para contraerla. Las preferencias de distribución se guardan para este navegador y usuario de Home Assistant.
- Pulse un dispositivo para abrir sus pestañas **Dispositivo**, **Programa**, **Dispositivos vinculados** y **Ajustes**.

La agrupación por habitación sigue las áreas de Home Assistant. Si no hay área asignada, el valor **Habitación** del MQTT retenido del dispositivo determina su habitación. El nombre de una habitación no crea enlaces de radio ni pertenencia a grupos.

<a id="change-a-temperature-or-mode"></a>
### Cambiar una temperatura o un modo

En la pestaña **Dispositivo**, ajuste la consigna y elija **Aplicar consigna**. Editar el número por sí solo no envía nada. Los botones de modo y preajuste envían su comando al pulsarlos. **Eco**, **Confort** y **Boost** dependen del dispositivo y de su configuración conocida.

El valor informado cambia cuando el dispositivo responde. Los dispositivos a pilas pueden tardar en recibir un comando; evite repetir una acción solo porque el valor mostrado aún no ha cambiado.

![Pestaña Dispositivo con temperatura de consigna, modos, preajustes e información del último informe](../images/device-control.png)

**Desconocido** significa que todavía no se ha aprendido un valor. **Sin conexión** significa que el dispositivo no está disponible; su última medición puede seguir visible. Un contacto de ventana cerrado es un estado normal, no un dispositivo no disponible.

<a id="weekly-schedules"></a>
## Programas semanales

Primero desactive **Ocultar programa** en Cube y después abra la pestaña **Programa** de un termostato.

1. Seleccione un día o un periodo de color y elija **Editar programa**.
2. Establezca la temperatura y la hora de fin. Arrastre los límites o utilice pasos de cinco minutos; las temperaturas avanzan en pasos de 0,5 °C.
3. Utilice **Dividir periodo** o **Eliminar periodo**, hasta trece periodos por día. El último termina a medianoche.
4. Copie un día a días seleccionados, días laborables, el fin de semana o toda la semana. También puede revisar una copia a otros termostatos.
5. Elija **Guardar días modificados** para enviar los borradores. Espere la confirmación de cada día.

Las ediciones y copias permanecen locales hasta guardar. **Descartar todos los borradores** no envía nada. Los borradores no se conservan al recargar el navegador. El guardado espera el acuse de recibo por radio y el perfil informado coincidente; una llamada de servicio de Home Assistant por sí sola no es una confirmación.

![Editor semanal con siete líneas temporales, un borrador local y controles para copiar días](../images/device-schedule.png)

Los días desconocidos nunca se rellenan con programas supuestos. El Cube no puede leer automáticamente un programa semanal existente de un termostato. Importe una copia compatible o cree explícitamente el programa deseado. Los programas conocidos mostrados son la última caché aprendida o reconocida del Cube.

Los controles de vacaciones también siguen **Ocultar programa** y aparecen aquí cuando el dispositivo los expone. Las horas del programa deben coincidir con el reloj local del termostato.

<a id="partners-and-radio-groups"></a>
## Dispositivos vinculados y grupos de radio

Desactive **Ocultar ajustes de red** en Cube para utilizar **Dispositivos vinculados**.

**Grupo de radio** muestra el grupo del dispositivo seleccionado y los demás miembros conocidos. **Cambiar grupo** permite elegir un grupo existente por sus miembros o introducir un ID personalizado. **Abandonar grupo** elimina únicamente la pertenencia de este dispositivo.

Las entradas distinguen **enlaces configurados**, **comunicación observada** y dispositivos conocidos solo por compartir un grupo. Compartir grupo no demuestra que exista un enlace directo. Los enlaces son direccionales: añadir o eliminar una dirección no cambia automáticamente el otro dispositivo.

Revise el dispositivo indicado y su interlocutor antes de confirmar un cambio de grupo o enlace.

![Pestaña de dispositivos vinculados con pertenencia a grupo y un enlace direccional configurado](../images/device-partners.png)

<a id="device-settings"></a>
## Ajustes del dispositivo

En **Ajustes**, edite el nombre y la habitación del dispositivo. Desactive **Ocultar ajustes avanzados** en Cube para mostrar los controles de temperatura, válvula, pantalla y reloj compatibles.

Los ajustes de temperatura incluyen temperaturas Confort/Eco, límites, compensación de medición y comportamiento con ventana abierta. Los radiadores también pueden exponer ajustes de Boost, descalcificación y válvula. Los campos disponibles dependen del dispositivo y de las entidades descubiertas.

**Revisar y enviar…** muestra el bloque completo de configuración antes de transmitirlo. Los campos vacíos siguen siendo desconocidos; rellene todos los valores obligatorios antes de enviar. Un icono de información junto a un valor importado significa **Copia importada — sin confirmar por radio**; pase el puntero o enfoque el icono para ver la ayuda. Los valores informados por el dispositivo tienen prioridad.

![Pestaña Ajustes con nombre del dispositivo y configuración de temperatura y válvula](../images/device-settings.png)

Los controles de restablecimiento y eliminación siguen **Ocultar ajustes de red**:

- **Olvidar dispositivo** elimina la entrada de la pasarela / Home Assistant; no restablece el dispositivo físico de fábrica.
- **Restablecer de fábrica** borra la configuración del dispositivo físico y puede requerir emparejarlo de nuevo.

Ambos requieren confirmación. Los controles de administración están disponibles para administradores de Home Assistant; siguen aplicándose los permisos normales de entidades y las reglas de acceso MQTT.

<a id="cube"></a>
## Cube

La pestaña **Cube** reúne el firmware y la configuración MQTT, el emparejamiento, las preferencias de visualización y los ajustes avanzados de radio (contraídos por defecto). La configuración de cada dispositivo permanece en su panel lateral.

![Actualizaciones de firmware y preferencias de visualización del Cube](../images/native-cube.png)

<a id="add-a-device"></a>
### Añadir un dispositivo

Elija **Emparejar dispositivo · 60 segundos** y ponga el termostato, contacto de ventana o botón Eco en modo de emparejamiento. Espere a que lleguen sus informes de radio y el descubrimiento MQTT.

<a id="show-the-controls-you-need"></a>
### Mostrar los controles que necesita

En la primera instalación del firmware, los tres interruptores de ocultación están **activados** por defecto:

| Preferencia | Qué se oculta al estar activada |
| --- | --- |
| **Ocultar programa** | Perfiles semanales y controles de vacaciones. |
| **Ocultar ajustes de red** | Grupos, enlaces directos y controles de restablecimiento y eliminación. |
| **Ocultar ajustes avanzados** | Configuración de temperatura, válvula y reloj. |

El Cube guarda estas preferencias, que se aplican en todo el panel. Desactivar un interruptor de ocultación revela controles; no cambia los ajustes del termostato.

<a id="restore-a-max-backup"></a>
## Restaurar una copia `.max`

Abra **Copias de seguridad → Importar copia de seguridad (.max)** y elija una exportación binaria compatible de [MAX! home automation](https://www.dmitry-kazakov.de/ada/max_home_automation.htm).

Para crear el archivo antes de sustituir el firmware original, siga [los pasos de copia de configuración anteriores](#before-the-first-flash-save-your-max-configuration). Es la exportación **Save configuration** de la herramienta, no una instantánea JSON de Home Assistant ni un volcado de memoria sin procesar.

La vista previa identifica dispositivos por su identidad de radio exacta. Revise los dispositivos y operaciones seleccionados:

| Operación | Qué modifica |
| --- | --- |
| **Nombres / áreas** | Nombres de Home Assistant y asignaciones de habitación seleccionados en la vista previa. |
| **Guardar valores de la copia** | Conserva los ajustes y programas compatibles en MQTT retenido sin enviar comandos al termostato. Se permiten registros parciales. |
| **Enviar al dispositivo** | Envía bloques completos de ajustes o días de programa revisados explícitamente y espera confirmación. |
| **Recuperar dispositivos ausentes** | Cuando el firmware compatible lo permite, restaura las identidades seleccionadas en el registro del Cube. No inventa lecturas ni enlaces físicos. |

No todos los archivos `.max` contienen todas las opciones. Los registros de termostatos de pared pueden omitir campos; no se incluyen el modo de pantalla, las fechas de vacaciones ni los ajustes del reloj. Los valores ausentes permanecen desconocidos. Conserve el archivo original y compruebe cada vista previa de restauración.

Los ajustes confirmados, los programas y los datos de registro de dispositivos se retienen en el **broker MQTT** y el Cube los carga tras reiniciarse. Active la persistencia en disco del broker y haga copias de sus datos además de Home Assistant. Un archivo `.max` no es una copia completa del sistema en funcionamiento.

<a id="configuration-backups-and-manual-restoration"></a>
## Copias de configuración y restauración manual

Abra **Copias de seguridad → Copia de configuración** para crear o descargar una instantánea JSON, cargar una de las cinco guardadas o importar un JSON exportado anteriormente. La instantánea incluye identidades conocidas de dispositivos, nombres del firmware, nombres personalizados de Home Assistant, habitaciones, grupos, dispositivos vinculados configurados, ajustes de temperatura/válvula, pantalla y programas semanales. También se decodifica el registro retenido del firmware, por lo que ocultar controles avanzados o programas no elimina valores conocidos de la copia. Se conservan los valores desconocidos y la procedencia importada/retenida.

Antes de que Home Assistant copie su configuración, el mecanismo previo a la copia de la integración crea y guarda una instantánea reciente en el almacenamiento de HA. Incluya **Configuración de Home Assistant** en la copia; una copia solo de complementos no puede contener el almacenamiento de la integración. Se utilizan el sistema de copias y el cliente MQTT existentes de HA, sin servidor ni complemento de copias independiente.

Para restaurar, cargue una instantánea, elija **Vista previa de restauración**, revise todas las diferencias y advertencias, seleccione **Confirmar restauración de configuración** y elija **Restaurar configuración**. Previsualizar o cargar un archivo no envía comandos a dispositivos. La confirmación caduca pronto y solo se puede usar una vez. Las identidades del Cube y los dispositivos se vuelven a verificar durante el trabajo; las identidades desconocidas y los bloques incompletos se omiten sin inventar valores predeterminados. La restauración solo añade configuración conocida compatible; no empareja, restablece de fábrica ni olvida dispositivos, ni elimina automáticamente otros enlaces.

El trabajo espera espacio en la cola de radio y los resultados de los comandos. **Acuse de recibo** significa aceptación del paquete; **Confirmado por el dispositivo** requiere un valor de radio explícito coincidente. Otros comandos concurrentes pueden detener el trabajo en lugar de confundirse con su resultado. **Cancelar operaciones restantes** detiene el trabajo no publicado; una operación ya enviada puede completarse. Los comandos fallidos o inciertos nunca se reintentan automáticamente. Los modos y consignas actuales se capturan como contexto, no para reproducirlos como comandos de calefacción.

![Instantáneas de configuración guardadas en Copias de seguridad](../images/native-backups.png)

![Vista previa de restauración con diferencias y confirmación explícita](../images/configuration-restore-preview.png)

Restaurar una copia de HA, reiniciar la integración o reconectar MQTT **nunca aplica automáticamente estas instantáneas JSON**. Use la página de copias/restauración para una restauración explícita. El comportamiento normal existente del registro retenido del Cube continúa de forma independiente.

<a id="room-heating-demand"></a>
## Demanda de calefacción por habitación

**Calefacción → Demanda de calor por habitación** centraliza las reglas compartidas por el panel, las entidades nativas HA y Decisión. Las áreas de Home Assistant tienen prioridad sobre los metadatos de habitación guardados. Cada habitación también dispone de un sensor nativo de apertura máxima de válvulas para sus automatizaciones.

Elija prioridad automática del termostato de pared, apertura de válvulas, grados faltantes o una combinación de válvula y temperatura. Configure aquí los valores comunes y las excepciones por habitación; **Decisión** utiliza esos mismos resultados sin un segundo conjunto de reglas.

Por defecto, tiene prioridad un **termostato de pared con datos recientes en directo**: demanda ON a **0,2 °C por debajo de la consigna** y OFF al alcanzarla; su modo OFF indica ausencia de demanda. Sin un termostato de pared utilizable, las válvulas usan **ON al 10 % / OFF al 5 %**. Los valores predeterminados son **120 segundos** de estabilidad por habitación y **900 segundos** de vigencia de datos de radio. Cambiar de fuente reinicia la demanda pendiente.

Con cobertura incompleta de radiadores, una apertura reciente en el umbral ON puede demostrar demanda; en caso contrario, el resultado sigue siendo desconocido, nunca OFF. Las alertas de radiadores ausentes se mantienen separadas de la demanda basada en el termostato de pared. El sensor de apertura máxima y el aprendizaje térmico pasivo siguen necesitando cobertura completa y reciente.

La tabla compacta muestra temperaturas actual/objetivo, grados faltantes, apertura y estado. Una llama indica demanda activa; los valores desconocidos son guiones, nunca cero. Abra los detalles de una fila para consultar fuente, regla, umbrales, cobertura y explicación sin cambiar ajustes.

![Demanda por habitación y salida Decisión opcional en simulación](../images/native-heating.png)

<a id="heating-decision"></a>
### Decisión de calefacción

**Calefacción → Decisión** puede controlar opcionalmente un relé `switch` de HA seleccionado explícitamente o un ayudante `input_boolean` para una automatización externa. Empieza desactivado, sin destino. La simulación está siempre disponible, sin casilla de activación. Elija destino y reglas y pulse **Aplicar**. Guardar no acciona nada: compruebe los resultados calculados antes de pulsar **Activar salida guardada** para ese destino guardado. Editar el destino o las reglas devuelve la salida a simulación. **Suspender control de salida** pausa el control real manteniendo disponible la simulación. Los modos desactivado y simulación no envían comandos al relé, ni siquiera OFF implícito al destino antes activo.

**Calefacción → Demanda de calefacción por habitación** es la única fuente de demanda, compartida por el panel, las entidades nativas de HA y Decisión. Configure aquí los umbrales comunes y las excepciones por habitación; solo hay una tabla de resultados. Cada habitación ocupa una fila compacta de altura fija, incluso en móviles: la temperatura medida y la consigna, los grados faltantes y la apertura de válvula permanecen visibles. Una llama indica demanda activa; de otro modo esa celda permanece vacía. Las lecturas desconocidas permanecen como guiones con un icono de advertencia, nunca se confunden con OFF ni con cero grados faltantes. El botón de detalles abre un panel independiente de solo lectura con el nombre completo de habitación, fuente, criterio, cobertura, umbrales y explicación del estado. Abrir detalles nunca inserta filas adicionales. Los valores siguen actualizándose con los detalles abiertos. Elija prioridad automática de pared con datos recientes (válvulas como alternativa), válvulas, grados faltantes o ambos con Y/O. Aquí también se configuran la vigencia de la habitación y su estabilidad opcional, sin duplicarlas en Decisión.

Las **reglas compartidas de habitación** ofrecen valores predeterminados comunes y ajustes independientes por habitación:

- Apertura máxima reciente de válvula de radiador, con umbrales ON/OFF separados.
- Grados faltantes `max(0, consigna − medida)`, con umbrales ON/OFF separados. Un termostato de pared reciente tiene prioridad. En su defecto, todos los radiadores deben tener pares recientes de temperatura/consigna; se usa el mayor déficit individual (no un promedio que pueda ocultar un radiador frío). La fuente es independiente del aprendizaje pasivo.
- Combine estos criterios con Y u O para obtener la demanda de referencia de la habitación.

**Decisión** solo agrega esos resultados compartidos y gestiona la salida seleccionada:

- Exija cualquier habitación, al menos N habitaciones o todas las seleccionadas. No seleccionar habitaciones significa todas las actuales. Las excluidas conservan sus entidades de demanda de HA.
- Como alternativa o complemento, use la suma de déficits positivos compartidos: por defecto ON ≥1,2 °C acumulados, OFF ≤0,3 °C acumulados. Las habitaciones cálidas nunca compensan las frías. Es un índice, no una temperatura media ni potencia de calefacción. Combine la regla por habitaciones y la de suma con Y u O.

Entre los umbrales ON/OFF, cada criterio conserva su resultado conocido anterior. Sin historial válido permanece desconocido. La **Estabilidad de demanda de habitación** opcional filtra cada resultado compartido, de modo que panel y entidades nativas siguen coincidiendo. La estabilidad ON/OFF global de Decisión filtra el agregado final (también útil para la regla de suma), independientemente de las duraciones mínimas ON/OFF del relé. Los valores globales predeterminados son 120 segundos en cada sentido y 180 segundos de mínimo ON/OFF. La estabilidad global y la duración mínima se solapan; ambas deben haber transcurrido. Adapte estos valores a los requisitos del fabricante del equipo.

**Incierto significa OFF.** Datos desconocidos o antiguos, ninguna habitación seleccionada restante o un Cube no disponible solicitan OFF inmediatamente, sin esperar la estabilidad OFF ni la duración mínima ON. Los datos conocidos aún pueden demostrar el resultado configurado: la cobertura parcial de válvulas puede demostrar ON por encima de su umbral, nunca OFF; una suma incompleta de déficits puede demostrar ON si el subtotal conocido ya alcanza el umbral ON, nunca OFF. Un destino no disponible se muestra como **Parada solicitada, sin confirmar**, nunca como OFF. La integración no puede detener físicamente un relé inaccesible. Al regresar los datos, vuelven a aplicarse la estabilidad ON y el mínimo OFF normales.

Los ajustes sobreviven a los reinicios, pero no los datos en directo, la histéresis ni los temporizadores. Se requieren datos nuevos y recientes antes de ON; una salida activa solicita OFF durante la espera. La migración elimina el cálculo dual anterior. Las reglas personalizadas de Decisión guardadas pasan a ser compartidas, con estabilización de habitación cero y sus temporizadores globales existentes. En otro caso se conservan los umbrales nativos anteriores con prioridad de pared y la estabilización por habitación, sin retardos globales adicionales, como antes. En instalaciones nuevas, los valores compartidos automáticos son válvula 10/5 %, diferencia 0,2/0 °C y estabilidad 120 s. Una salida antes activa pasa a simulación durante esta unificación y requiere reactivación explícita; no se envía ningún comando al destino antiguo. Los reinicios posteriores conservan el modo guardado, no estados enclavados en directo. Editar reglas compartidas también pausa la salida activa. Las identidades existentes de entidades de habitación permanecen estables; sus estados coinciden ahora con las reglas compartidas. El aprendizaje térmico pasivo no cambia.

<a id="passive-thermal-profiles"></a>
## Perfiles térmicos pasivos

**Térmico → Perfiles térmicos → Ajustes térmicos** permite activar el aprendizaje opcional de solo lectura. Seleccione una fuente de actividad de calefacción:

- **Estado del interruptor:** una entidad `switch` existente, leída como encendida/apagada. Indica el estado del relé, no necesariamente el funcionamiento del quemador.
- **Estado o atributo:** el estado o un atributo opcional de una entidad, con valores activos e inactivos explícitos. Los valores no coincidentes/no disponibles permanecen desconocidos.
- **Estimación por temperatura de retorno:** un sensor común de agua de retorno con umbrales ON/OFF y retardo configurables. Siempre se etiqueta como estimación: el retorno caliente no demuestra circulación ni funcionamiento de la caldera. No hay cambio automático desde otra fuente a este modo.

Los sensores de retorno y temperatura exterior son contexto opcional en todos los modos. Para la temperatura exterior también puede seleccionar una entidad `weather` de Home Assistant: se usan sus atributos actuales `temperature` y `temperature_unit` (no los pronósticos), con las mismas comprobaciones de vigencia y disponibilidad que los sensores de temperatura. Si hace falta, elija un sensor de temperatura por habitación. En otro caso, las medidas recientes de termostatos de pared MAX tienen prioridad sobre la mediana de temperaturas de radiadores. Si un termostato de pared conocido no está disponible, la habitación permanece desconocida en vez de pasar a los radiadores. Solo las habitaciones sin termostato de pared conocido usan la mediana de radiadores. Las consignas nunca se usan como temperatura de habitación. Las unidades se convierten a °C.

Los perfiles muestran ritmos observados de calentamiento/enfriamiento (°C/h), retardo de reacción (minutos), subida residual tras el cierre (°C), recuentos de observaciones y confianza. Son respuestas empíricas, no capacidad térmica física, potencia ni clasificación de aislamiento. Las tarjetas compactas muestran calentamiento y enfriamiento como cambios de temperatura con signo en una hora, con recuento, respaldo y alcance histórico de cada métrica. Los resultados ausentes siguen siendo guiones, no cero, con un único aviso de aprendizaje por habitación sin observaciones completadas. Reacción y subida residual permanecen en **Ver detalles**. **Detalles avanzados** contiene solo un balance de observaciones, influencias observadas y limitaciones de datos; ya no enumera cada combinación como pestaña histórica. Un bloqueo común por datos de red se muestra una sola vez sobre las tarjetas, con las habitaciones cuya cobertura de radiadores es incompleta y un enlace a Dispositivos. Los resúmenes históricos siguen disponibles con la recogida pausada o bloqueada, sin afirmar que sean datos recientes.

Cada métrica usa al menos tres **observaciones históricas similares** cuando existen: misma topología/totales de radiadores y número de abiertos en la habitación; banda de diferencia interior–exterior dentro de 5 °C, apertura de habitación dentro de 25 puntos porcentuales, número de otros radiadores abiertos dentro de uno, suma de otras aperturas dentro de 100 puntos y banda de retorno dentro de 10 °C. Son condiciones históricas próximas, no predicciones actuales. Sin suficientes observaciones, la tarjeta indica **Historial global — condiciones diferentes**. El contexto actual antiguo o ausente no puede establecer similitud. El cálculo usa observaciones completadas brutas, no un promedio de promedios de casos. Cada métrica tiene su propia mediana, recuento e intervalo central observado (cuartiles interpolados o extremos si hay menos de cuatro observaciones). El respaldo es bajo con menos de tres, medio con menos de diez y alto a partir de diez; no es prueba estadística ni intervalo de predicción. Las observaciones antiguas sin condiciones siguen siendo válidas para el historial global, sin inventarles contexto meteorológico ni de red. Estos perfiles son estrictamente pasivos: no predicen temperaturas ni controlan la calefacción.

El sistema tiene una sola fuente compartida de actividad de calefacción. Los perfiles comparables también requieren posiciones actuales y recientes de todas las válvulas conocidas, incluidas las de fuera de la habitación. Distinguen el número de radiadores abiertos de la habitación y su banda de apertura media (25 puntos porcentuales), el número abierto en otras habitaciones y su banda de apertura sumada (100 puntos) y, si está disponible, la banda de temperatura de retorno común (10 °C). Una huella de topología evita mezclar asignaciones diferentes de radiadores/habitaciones. Abierto significa una posición informada superior a cero; estos porcentajes son posiciones de válvula, **no caudales ni proporciones de potencia**. El Cube solo ve sus radiadores MAX conocidos: no mide circuitos manuales/no emparejados, cambios de bomba ni equilibrado hidráulico. El modelo aprende respuestas observadas en condiciones comparables; no calcula caudal físico ni vatios.

El resumen avanzado de influencias compara el calentamiento con la apertura de la habitación, otros radiadores abiertos y el retorno, y el enfriamiento con la diferencia interior–exterior. Empareja las demás bandas de condiciones registradas, topología y temperatura interior, requiere tres observaciones por nivel en al menos dos grupos emparejados disjuntos y solo informa cambios de al menos 0,05 °C/h con acuerdo direccional de al menos el 75 %. La falta de contexto de retorno, bandas de temperatura amplias o comparaciones contradictorias no permiten establecer tendencia. Se muestran recuentos y niveles comparados; las influencias sin respaldo se agrupan como indeterminadas. Son asociaciones, no efectos causales: cambios no medidos de impulsión, bomba, tiempo, ocupación u otros pueden confundirlas. La presentación no elimina ni modifica observaciones. Datos de válvula ausentes/antiguos/solo retenidos, o un sensor de retorno configurado sin lectura reciente, bloquean nuevo aprendizaje en vez de inventar evidencia. Las ventanas estables válidas pueden terminar cuando cambia el contexto de red; ese cambio no inventa una transición de calentamiento, retardo de reacción ni nueva medición. El almacenamiento acotado de esquema 3 acepta historiales de esquema 1/2 sin añadir contexto inventado.

El retorno sigue siendo opcional. Puede distinguir una red fría de otra ya caliente y separar regímenes observados, pero no revela la temperatura de impulsión: cambiar la consigna de impulsión de la caldera aún puede confundir resultados. Ni el retorno por sí solo ni las sumas de apertura miden circulación, potencia del quemador ni potencia por habitación. Harían falta un sensor de impulsión y una medida real de caudal para calcular la transferencia térmica del agua; aquí no se infieren.

Solo contribuyen segmentos completados con suficientes mediciones distintas; las temperaturas MQTT almacenadas y repetidas no crean observaciones independientes. El firmware con marcadores RF específicos de temperatura permite contar temperaturas iguales repetidas como mediciones distintas: un segmento estable completado puede indicar **0 °C/h**. El retardo de reacción permanece desconocido si no se observa subida. El firmware antiguo mantiene un muestreo conservador basado en cambios de valor; repetir publicaciones MQTT por sí solo nunca renueva la vigencia de la medición. Cambios grandes de retorno/exterior interrumpen el segmento; los perfiles no afirman normalización meteorológica. Ventanas, lecturas antiguas/ausentes, cobertura incompleta de radiadores y actividad desconocida interrumpen el aprendizaje. Los contactos ausentes no se suponen cerrados. Las habitaciones sin contactos configurados no pueden detectar ventanas abiertas.

El aprendizaje está desactivado por defecto y no selecciona entidades automáticamente. Los ajustes y resúmenes acotados sobreviven a reinicios, pero las observaciones activas nunca se reanudan tras un reinicio o un vacío de datos. Pausar conserva resultados; cambiar fuentes, umbrales o asignaciones de sensores borra los perfiles aprendidos para evitar mezclar datos incompatibles. Esta función nunca modifica la salida de Decisión, el estado de la caldera, los comandos de válvula, las consignas ni los programas. No habilita ni implementa control predictivo.

![Perfiles térmicos pasivos con observaciones históricas y sus recuentos](../images/native-thermal.png)

<a id="firmware-updates"></a>
## Actualizaciones de firmware

Estas instrucciones se aplican a un Cube que ya utiliza **Recovery**.

Abra **Cube → Instalar firmware → Actualizar firmware instalado** y pulse **Revisar actualización**. Revise las versiones instalada y de destino y las notas de publicación de GitHub; elija **Instalar actualización** o **Reinstalar firmware**. Home Assistant consulta GitHub, detecta el modo **Normal / No credit** existente del Cube, descarga y autentica el firmware correspondiente, lo instala por **Ethernet** y verifica el Cube reiniciado. No hay selección de modo, selector de archivos ni copia a unidad USB. Se conservan los ajustes MQTT y emparejamientos; la misma acción reinstala la versión actual si el Cube ya está actualizado.

Home Assistant comprueba las versiones oficiales al arrancar y cada seis horas. Abra **Ajustes → Sistema → Actualizaciones** o use **Cube → Actualizaciones de firmware Recovery**.

- **Buscar actualizaciones de firmware** solicita una comprobación nueva si no se ofrece actualización.
- **Instalar actualización en Home Assistant** abre el diálogo nativo. Elija allí **Instalar** para descargar, autenticar y cargar el firmware firmado por Ethernet.
- **Descargar UF2 firmado para USB** descarga el paquete que coincide con el modo Normal / No credit informado por el Cube. Entre en la unidad USB de Recovery con el botón inferior y copie allí el UF2 firmado.

El actualizador conserva el modo de crédito, ajustes y emparejamientos existentes. Un modo de crédito desconocido bloquea la instalación. Mantenga alimentación y Ethernet conectados y verifique la versión informada tras el reinicio. Una descarga o carga completada por sí sola no se presenta como instalación correcta.

Si el Cube ya está en **recuperación Ethernet**, el mismo asistente lo detecta y reanuda la carga sin `B01` ni USB. Home Assistant debe conocer ya el Cube: HA guarda la dirección, versión de origen y modo Normal / No credit del último informe MQTT para conservarlos después de reiniciarse. Este contexto de recuperación no almacena credenciales MQTT. La revisión identifica estos valores como los últimos conocidos. Puesto que el punto de acceso de recuperación actual no expone identidad de dispositivo, HA también verifica la MAC del Cube en su tabla local de vecinos IPv4 tras conectar. Esto exige que HA y Cube estén en la misma LAN; una MAC desconocida o diferente bloquea la carga. Una conexión enrutada sin visibilidad de la MAC local no puede usar este atajo.

Use paquetes **UF2** firmados con Recovery; no copie aplicaciones `.bin` sin procesar a su unidad. Consulte las [instrucciones de actualización y recuperación del firmware](https://github.com/fensoft/a-culfw/blob/v12.0.1/culfw/Devices/CUBe/RECOVERY.md#normal-remote-and-usb-updates-after-migration).

El firmware procede de las [versiones oficiales de a-culfw en GitHub](https://github.com/fensoft/a-culfw/releases). Se necesita Internet para buscar y descargar versiones; la calefacción diaria sigue usando MQTT local. Actualizar el código Python de la integración HACS exige **reiniciar Home Assistant**.

<a id="diagnostics"></a>
## Diagnóstico

Diagnóstico combina la vista general del sistema y los detalles para resolver problemas: dispositivos conocidos y conectados, cobertura de batería, cola de radio, reloj, tiempo de actividad y estado MQTT. Los valores ausentes siguen desconocidos; la telemetría antigua se etiqueta como último informe.

El reloj muestra la fuente de sincronización y el tiempo desde la última sincronización cuando el firmware lo admite. HA envía UTC por la conexión MQTT existente al arrancar y cuando el Cube reconecta/reinicia, con limitación de frecuencia; NTP del firmware sigue siendo alternativa. No se inicia un servidor local NTP ni HTTP de hora.

Los administradores pueden consultar **Cola de comandos** y **Diario de comandos**. Las filas muestran destino, secuencia de comando, antigüedad, intentos y motivo de espera. El historial está limitado a 200 entradas y distingue solicitado, en cola/pendiente, enviado, con acuse, confirmado y fallido. No registra cargas MQTT arbitrarias ni credenciales del broker. Los estados de comandos retenidos al arrancar no se presentan como solicitudes nuevas. Las consignas nuevas aún no enviadas pueden sustituir pendientes del mismo dispositivo; se conservan los comandos en curso y el orden ajeno de la cola.

Los detalles de cola, fuente de reloj y metadatos de confirmación requieren firmware compatible. Con firmware antiguo, lo ausente permanece desconocido; siguen funcionando los recuentos generales de cola disponibles y los controles existentes.

Diagnóstico separa el estado actual de conexión, identidad, reloj y cola de los contadores de actividad y detalles técnicos. Expanda una sección para firmware, red, reloj, historial o información individual de dispositivos.

Las desconexiones y errores históricos cuentan eventos desde el arranque; un total no nulo no significa por sí solo que el Cube esté fallando actualmente.

![Diagnóstico con estado actual, contadores y detalles técnicos desplegables](../images/native-diagnostics.png)

Para solicitar ayuda, elija **Descargar diagnóstico (JSON)**. Crea un informe local con alias de dispositivos y omite credenciales, direcciones de red/radio, números de serie, nombres de dispositivo y paquetes sin procesar. La página puede mostrar esos detalles; utilice el informe anonimizado al compartir un problema.

<a id="troubleshooting"></a>
## Solución de problemas

| Problema | Qué comprobar |
| --- | --- |
| Falta la entrada lateral | Espere al arranque y descubrimiento MQTT de Home Assistant y pruebe **Añadir integración → MAX! Cube**. Consulte los registros de HA si falla la configuración. |
| El panel abre pero no aparece Cube | Confirme que MQTT de Home Assistant y Cube usan el mismo broker. Compruebe Ethernet y los ajustes guardados del broker del Cube. |
| Faltan dispositivos | Deje transmitir a los dispositivos a pilas. Compruebe emparejamiento, descubrimiento MQTT y filtros de admisión por radio activados. |
| Un ajuste o número de serie está vacío | El Cube aún no lo ha aprendido o la copia no lo contiene. Los valores desconocidos no se adivinan. |
| Faltan programas o controles avanzados | Desactive el interruptor de ocultación correspondiente en Cube, use una cuenta administradora y compruebe que sus entidades MQTT estén habilitadas. |
| Los comandos permanecen en cola | Los dispositivos a pilas y límites de transmisión pueden retrasarlos. Compruebe cola y último informe del dispositivo antes de reintentar. |
| Un dispositivo muestra Error de radio | Examine último informe, batería, señal y estado del comando. Use Diagnóstico para distinguir advertencias del dispositivo de problemas del Cube o MQTT. |
| La batería figura Desconocida | No se ha recibido un informe de batería utilizable; desconocida no significa que la batería esté bien. |
| El descubrimiento no encuentra Cube | Use dirección manual para otra subred, redes de contenedores o un puerto de consola personalizado. Compruebe que HA acceda al Cube. |
| Actualización de firmware sin confirmar | Compruebe alimentación, acceso LAN y versión informada tras reiniciar antes de reintentar. |
| No aparece la versión nueva de la integración | Reinicie Home Assistant tras cambios Python y vuelva a abrir el panel. |

Al abrir una [incidencia](https://github.com/fensoft/ha-max-cube/issues), describa la acción, el resultado esperado y la hora aproximada y adjunte el JSON de diagnóstico anonimizado. Mantenga privadas las credenciales y exportaciones `.max` personales.

<a id="on-your-phone"></a>
## En su teléfono

El mismo panel se adapta a pantallas estrechas, con tarjetas de habitaciones y pestañas de dispositivos accesibles desde la barra lateral.

![Vista Dispositivos de MAX! Cube en la pantalla estrecha de un teléfono](../images/native-mobile.png)

![Vista compacta de habitaciones en el teléfono](../images/native-rooms-mobile.png)

![Demanda por habitación y simulación de Decisión en el teléfono](../images/native-heating-mobile.png)

---

[Detalles avanzados de importación y programas](../../frontend/README.md) · [Guía de compilación y pruebas para desarrolladores](../../HACS.md) · [Notas sobre pruebas de estabilidad](../TESTING.md) · [Código del firmware](https://github.com/fensoft/a-culfw) · [Licencia](../../LICENSE)
