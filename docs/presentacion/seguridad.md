---
title: Seguridad y privacidad de EVAL
owner: TBD
sources:
  - backend/app/Application/Academic/Authorization/AcademicAuthorization.php
  - backend/app/Policies/Academic/AcademicPolicy.php
  - backend/app/Http/EvalHttpApplication.php
  - backend/routes/academic.php
  - docs/privacidad/aviso-de-privacidad.md
  - docs/operaciones/fase-1-servidor-produccion.md
verified: 2292392
status: current
---

# 12. Seguridad y privacidad

> Este análisis técnico no es una auditoría ni un dictamen legal. Los permisos dependen de operación, estado y destinatario; esta matriz resume, no reemplaza cada política.

## Actores y permisos

| Rol | Lectura o acción representativa | Restricción relevante |
| --- | --- | --- |
| Dirección (`director_admin`) | Lee periodo, matrículas, asignaciones y determinados trabajos académicos. | El despachador rechaza mutaciones de negocio de dirección. |
| Subdirección (`vice_principal`) | Gestiona catálogo, periodos, matrículas y asignaciones. | Las transiciones requieren estados y contexto válidos; no se infiere permiso universal sobre entregas. |
| Docente (`teacher`) | Lee su asignación y actividad, crea actividad para asignación propia. | Propiedad, asignación activa y periodo activo según operación. |
| Estudiante (`student`) | Lee su matrícula, actividad elegible y su entrega. | Matrícula activa en periodo, grado y sección cuando corresponda; no accede por escoger otro curso. |

[Autorización académica](../../backend/app/Application/Academic/Authorization/AcademicAuthorization.php) verifica credenciales, identidad activa, roles y objeto; [AcademicPolicy](../../backend/app/Policies/Academic/AcademicPolicy.php) diferencia rechazo de lectura y escritura. El [despachador académico](../../backend/routes/academic.php) rechaza mutaciones de dirección. Actividades históricas conservan su ruta incluso si la asignación original se cerró, bajo las comprobaciones indicadas en código. Otros controladores pueden tener reglas adicionales: validar cada endpoint antes de presentar esta matriz como exhaustiva.

## Autenticación y frontera

[La composición HTTP](../../backend/app/Http/EvalHttpApplication.php) configura sesiones locales con `EVAL_SESSION_MINUTES` (30 por defecto), acceso QR/PIN estudiantil limitado a orígenes escolares y una puerta externa separada para docentes. La misma fuente configura cabeceras `nosniff`, `no-referrer`, `SAMEORIGIN` y política de permisos; HSTS se omite deliberadamente para el certificado LAN descrito en código. El acceso remoto es opcional, no prerrequisito del aula. El [aviso de privacidad](../privacidad/aviso-de-privacidad.md) describe huellas de códigos, registros de intentos y revocación/desactivación; está pendiente de aprobación institucional. No incluir credenciales, tarjetas, cookies ni datos reales en demostraciones.

## STRIDE: amenazas y límites

| Categoría | Riesgo | Control observado / pendiente |
| --- | --- | --- |
| Suplantación | Robo de sesión o credencial | Sesión local y puerta externa docente; **pendiente:** validar certificados y prácticas de custodia en dispositivos reales. |
| Manipulación | Cambiar una entrega fuera de asignación | Autorización en servidor y transacciones; **pendiente:** probar escenarios de extremo a extremo en despliegue objetivo. |
| Repudio | Negar cambio académico | Historia y eventos de ciclo de vida; **pendiente:** gobernanza y revisión de auditoría. |
| Divulgación | Datos de menores o rutas de archivos expuestos | Alcance por rol y offload posterior a autorización; **pendiente:** revisión de permisos físicos, copias y registros. |
| Denegación de servicio | Saturación de red, workers o disco | Salud y dimensionamiento descritos en [operación](operacion.md); **pendiente:** umbrales de capacidad escolar. |
| Elevación de privilegios | Intentar mutar como dirección o acceder a otro grado | Rechazo en despachador y controles de objeto; **pendiente:** validación completa de todas las rutas. |

La clasificación de amenazas y pendientes es **inferencia**, no evidencia de explotación. El [aviso](../privacidad/aviso-de-privacidad.md) identifica datos escolares, cuentas, archivos y derechos de familias; aún faltan responsable de contacto, plazo de conservación y revisión legal, especialmente para menores. No afirmar cumplimiento legal o aceptación del colegio antes de esas decisiones. Proteger las copias y limitar acceso por necesidad son propuestas operativas sujetas a aprobación.
