<a id="installation-and-operation"></a>
# Instalación y funcionamiento

[English](../../docs/INSTALLATION.md) | [Français](INSTALLATION.fr.md) | [Español](INSTALLATION.es.md) | [Italiano](INSTALLATION.it.md) | [Deutsch](INSTALLATION.de.md)

La [guía de usuario de MAX! Cube](es.md) es el manual de instalación y uso diario e incluye las capturas utilizadas en la página del repositorio HACS.

**Instalación desde Marketplace:** con HACS / Marketplace instalado, busque **MAX! Cube** en su catálogo predeterminado, abra **MAX! Cube - Direct MQTT** de **fensoft** en la categoría **Integración** y descargue la última versión estable. Reinicie Home Assistant y abra **MAX! Cube** en la barra lateral. No necesita un repositorio personalizado. Si falta la entrada, añada **MAX! Cube** desde **Ajustes → Dispositivos y servicios → Añadir integración**. [Abrir la ficha de Marketplace](https://my.home-assistant.io/redirect/marketplace_repository/?owner=fensoft&repository=ha-max-cube&category=integration).

- [Instalar en Home Assistant](es.md#install-in-home-assistant)
- [Conectar su Cube y configurar MQTT](es.md#connect-your-cube)
- [Dispositivos y controles diarios](es.md#devices)
- [Programas semanales](es.md#weekly-schedules)
- [Dispositivos vinculados y grupos de radio](es.md#partners-and-radio-groups)
- [Ajustes del dispositivo](es.md#device-settings)
- [Configuración del Cube](es.md#cube)
- [Copias de seguridad y restauración manual](es.md#configuration-backups-and-manual-restoration)
- [Demanda de calefacción](es.md#room-heating-demand) y [Decisión](es.md#heating-decision)
- [Perfiles térmicos pasivos](es.md#passive-thermal-profiles)
- [Actualizaciones de firmware Recovery](es.md#firmware-updates)
- [Diagnóstico](es.md#diagnostics) y [solución de problemas](es.md#troubleshooting)

<a id="which-firmware-procedure-should-i-use"></a>
## ¿Qué procedimiento de firmware debo usar?

El firmware instalado en el Cube es el de este proyecto, **basado en a-culfw** y mantenido en [fensoft/a-culfw](https://github.com/fensoft/a-culfw), con soporte MQTT directo. Sustituye el firmware eQ-3 original. Instalar la integración mediante HACS no flashea por sí mismo el Cube.

Para actualizaciones automáticas por Ethernet, abra **Cube → Instalar firmware → Actualizar firmware instalado → Revisar actualización**. El instalador selecciona automáticamente la variante Normal / No credit existente, la descarga de GitHub y verifica el Cube tras instalarla. No se necesita conexión USB ni reconfigurar MQTT. Esto requiere Recovery.

Para un Cube que ya utiliza Recovery, use la entidad de actualización de firmware de Home Assistant o **Cube → Actualizaciones de firmware Recovery**. Las actualizaciones USB utilizan un UF2 firmado en la unidad Recovery. El asistente **Instalar firmware** del panel permite configurar MQTT por Ethernet mediante descubrimiento del Cube y credenciales de una cuenta exclusiva del Cube introducidas manualmente; nunca copia las credenciales MQTT de Home Assistant. Consulte [Conectar su Cube](es.md#connect-your-cube) para configurar el broker. Esta ruta del asistente no es el procedimiento de primera instalación de las versiones firmadas actuales.

Para un Cube que todavía utiliza el firmware original, siga las [instrucciones de migración y estado del hardware](https://github.com/fensoft/a-culfw/blob/v12.0.1/culfw/Devices/CUBe/RECOVERY.md#migration-and-hardware-status) del proyecto de firmware. El código y las instrucciones de migración permanecen en ese proyecto.

<a id="development-and-verification"></a>
## Desarrollo y verificación

Consulte [Compilar, empaquetar y publicar](../../HACS.md) para el empaquetado y los comandos de pruebas de desarrolladores, [Notas de implementación del frontend](../../frontend/README.md) para el comportamiento de importación y programas, y [Pruebas y estabilidad](../TESTING.md) para las comprobaciones simuladas registradas y el procedimiento de banco de pruebas de hardware dedicado.
