---
title: Operación, riesgos y recuperación de EVAL
owner: TBD
sources:
  - backend/app/Http/HealthCheck.php
  - backend/app/Infrastructure/Observability/EvalLog.php
  - deploy/windows/EvalServer.psm1
  - docs/operaciones/fase-1-servidor-produccion.md
  - docs/operaciones/servidor-siempre-encendido.md
  - docs/operaciones/backup-y-restauracion.md
verified: 2292392
status: current
---

# 12. Operación

> Esta guía no acredita una instalación escolar ni autoriza intervenciones. El propietario operativo y las decisiones de servicio están pendientes.

## Salud, configuración y observabilidad

[HealthCheck](../../backend/app/Http/HealthCheck.php) verifica conexión mediante `SELECT 1`, escritura en materiales y entregas, y espacio libre. Responde 200 o 503 con estados por comprobación; el umbral por defecto es 2 GiB y `EVAL_HEALTH_MIN_FREE_BYTES` lo configura. No prueba todas las consultas, permisos académicos, restaurabilidad ni conectividad desde una tablet. El endpoint no requiere sesión, aunque la puerta externa se evalúa antes según [la aplicación HTTP](../../backend/app/Http/EvalHttpApplication.php).

[EvalLog](../../backend/app/Infrastructure/Observability/EvalLog.php) genera JSON por canal y día, con método, ruta sin consulta, estado y duración para accesos y correlación para errores; `EVAL_LOG_DIR` y `EVAL_LOG_RETENTION_DAYS` controlan destino y retención (30 días por defecto). Si el directorio no es utilizable usa el registro de errores de PHP. No registra cuerpos, cookies ni argumentos de llamadas; las excepciones sí pueden contener mensajes y trazas sin argumentos, por lo que requieren acceso restringido y revisión antes de compartir.

[EvalServer.psm1](../../deploy/windows/EvalServer.psm1) valida nombres como `EVAL_DB_NAME`, `EVAL_DATA_ROOT`, `EVAL_HTTPS_PORT`, `EVAL_WORKERS` y `EVAL_BACKUP_DIR`, y protege el archivo de configuración. Son nombres de configuración, no valores del colegio. El operador autorizado debe verificar destino y permisos sin divulgar claves. Nunca usar `eval_institucional` como sustituto de `eval_dev` o `eval_carga`.

## Guías y respuesta

| Situación | Respuesta propuesta y fuente | Límite |
| --- | --- | --- |
| 503 o falla de salud | Identificar comprobación y correlación; revisar registros pertinentes según [guía IIS](../operaciones/fase-1-servidor-produccion.md). | No reiniciar servicios escolares sin autorización; no presupone fallo de BD. |
| Disco o copia | Confirmar capacidad, integridad y copia de base y archivos; consultar [backup](../operaciones/backup-y-restauracion.md). | Simulacro aislado y restauración institucional requieren responsables y destino aprobados. |
| Corte o traslado | La [guía IIS](../operaciones/fase-1-servidor-produccion.md) describe pruebas de cierre; la [guía del servidor](../operaciones/servidor-siempre-encendido.md) trata el traslado. | No interpretar las guías como evidencia de una prueba real. |
| Reversión | La [guía IIS](../operaciones/fase-1-servidor-produccion.md) describe rollback del modo web; la [guía del servidor](../operaciones/servidor-siempre-encendido.md) prevé detener el origen para evitar nuevas escrituras durante el traslado. | Revertir software no revierte automáticamente datos; coordinar recuperación antes de cualquier retorno. |

## Riesgos y decisiones pendientes

| Riesgo | Mitigación propuesta | Evidencia o decisión pendiente |
| --- | --- | --- |
| Red, energía o servidor fuera de servicio | Plan de contingencia y aceptación LAN/WLAN. | Prueba autorizada en colegio, responsable y tiempos objetivo. |
| Saturación de workers, BD o disco | Vigilar latencia, cola, errores y capacidad; medir escenario realista aislado. | Umbrales y capacidad escolar; ver [escalabilidad](escalabilidad.md). |
| Pérdida o divergencia de datos | Copias protegidas, verificadas y simulacro de recuperación. | Frecuencia real, RPO/RTO, consistencia y evidencia de restauración. |
| Exposición de datos de menores | Mínimo privilegio, resguardo de copias y registros. | Revisión legal y política institucional; ver [seguridad](seguridad.md). |
| IIS o cambio de equipo no validado | Ejecutar aceptación solo con autorización y mantener plan de retorno. | La [guía IIS](../operaciones/fase-1-servidor-produccion.md) declara instaladores sin probar en colegio. |

La guía local `docs/operaciones/despliegue-servidor-lan.md` está sin seguimiento y puede faltar en una copia limpia; no es fuente de esta guía. No se ejecutaron servicios ni pruebas de recuperación. Los runbooks enlazados deben revisarse contra el entorno y autoridad vigentes antes de aplicarse.
