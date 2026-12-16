---
title: Escalabilidad y continuidad de datos EVAL
owner: TBD
sources:
  - backend/database/migrations/2026_10_08_000014_create_academic_notifications.php
  - backend/database/migrations/2026_10_07_000006_create_local_authentication.php
  - backend/app/Application/Academic/Commands/AcademicNotifications.php
  - backend/app/Infrastructure/Persistence/Academic/AcademicWriteTransaction.php
  - docs/pruebas/carga/c5-global-write-lock.md
  - docs/operaciones/backup-y-restauracion.md
verified: 2292392
status: current
---

# 11. Escalabilidad de la base de datos

> Los índices son oportunidades para el optimizador, no garantía de un plan ni de latencia; faltan planes y volúmenes medidos en el entorno objetivo.

## De consulta a índice

| Consulta observable | Índice definido | Relación y límite |
| --- | --- | --- |
| Feed propio por `recipient_id`, `id < cursor`, orden descendente y límite 51 | `academic_notifications(recipient_id,id)` | Alinea destinatario y recorrido por cursor; confirmar con EXPLAIN y datos representativos. |
| Contar no leídas por destinatario y `read_at IS NULL` | `academic_notifications(recipient_id,read_at)` | Alinea igualdad y filtro de lectura; el costo del conteo crece con sus entradas. |
| Actividad de sesión | `local_sessions(last_activity)` | La migración lo declara; no se afirma aquí un plan de limpieza específico. |

Fuentes: [consultas de notificaciones](../../backend/app/Application/Academic/Commands/AcademicNotifications.php), [migración de notificaciones](../../backend/database/migrations/2026_10_08_000014_create_academic_notifications.php) y [migración de autenticación](../../backend/database/migrations/2026_10_07_000006_create_local_authentication.php). El feed lee como máximo 51 para devolver hasta 50 y un cursor; no equivale a paginar todos los datos de la aplicación. **Propuesta:** medir planes, cardinalidad y costo de escrituras antes de añadir índices; cada índice también ocupa espacio y requiere mantenimiento.

## Concurrencia, crecimiento y sesiones

[AcademicWriteTransaction](../../backend/app/Infrastructure/Persistence/Academic/AcademicWriteTransaction.php) bloquea primero la fila de `academic_write_guard`, descubre y bloquea registros, valida, asigna ordinal, escribe eventos y confirma. Reintenta hasta tres veces solo en condiciones definidas; un resultado de commit desconocido no debe suponerse fallido. El [análisis C5](../pruebas/carga/c5-global-write-lock.md) explica que el ordinal ordena validación e historia: quitar el bloqueo o sustituirlo por autoincremento exige rediseño, no es ajuste trivial. **Inferencia:** las escrituras académicas serializadas pueden limitar rendimiento con contención, aunque el informe de carga no identificó ese bloqueo como cuello de botella de su mezcla.

Las notificaciones conservan historia mediante restricciones de la migración; archivos y versiones, historial académico y sesiones también requieren espacio. **Propuesta:** observar crecimiento de BD, adjuntos, índices y disco, con política de retención aprobada; no borrar historia para liberar espacio sin evaluar invariantes y obligaciones. `local_sessions` guarda `payload`, `last_activity` y revocación; el vencimiento de sesión y sus límites operativos se tratan en [seguridad](seguridad.md).

## Copia y restauración

Una recuperación útil necesita base y archivos correspondientes, verificación de integridad y ensayo de restauración aislado, no solo un ZIP existente. [Backup y restauración](../operaciones/backup-y-restauracion.md) describe los componentes, manifiesto y procedimiento general. Sus cifras históricas de tablas y ejemplos de desarrollo no son inventario actual ni permiso para restaurar sobre datos institucionales. Frecuencia efectiva, RPO/RTO, consistencia entre archivos y BD y último simulacro quedan pendientes de evidencia y aprobación operativa. Véase [operación](operacion.md).
