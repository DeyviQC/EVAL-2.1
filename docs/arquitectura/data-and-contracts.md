---
title: EVAL — datos y contratos
owner: TBD
sources:
  - backend/database/migrations/**
  - backend/routes/academic.php
  - backend/app/Http/Controllers/Academic/ActivityDeliveryController.php
  - backend/app/Http/Controllers/Academic/MaterialController.php
  - backend/app/Http/Controllers/Academic/FoundationController.php
  - backend/app/Infrastructure/Authentication/LocalSessionAuthentication.php
  - backend/app/Infrastructure/Authentication/StudentQuickLogin.php
  - frontend/src/features/academic-foundation/api.ts
  - frontend/src/features/academic-foundation/contracts.ts
verified: 2292392
status: current
---

# Datos y contratos

Las [migraciones del backend](../../backend/database/migrations/) son la fuente del esquema Laravel. El [despachador](../../backend/routes/academic.php) conecta `EVAL_MATERIAL_ROOT` al almacenamiento local de materiales y proporciona al controlador de actividades y entregas un directorio `deliveries` separado, vecino de esa raíz. Los registros de base de datos y los archivos adjuntos son partes distintas del estado.

## Relaciones académicas principales

<!-- Fragmento derivado de las dos migraciones enlazadas; no editar a mano. -->

```mermaid
erDiagram
    retained_identities ||..o{ student_enrollments : student_id
    academic_periods ||..o{ student_enrollments : academic_period_id
    grades ||..o{ student_enrollments : grade_id
    sections ||..o{ student_enrollments : "section_id + grade_id"
    retained_identities ||..o{ teaching_assignments : teacher_id
    academic_periods ||..o{ teaching_assignments : academic_period_id
    instructional_entries ||..o{ teaching_assignments : instructional_entry_id
    grades ||..o{ teaching_assignments : grade_id
    sections ||..o{ teaching_assignments : "section_id + grade_id"
    teaching_assignments o|..o| teaching_assignments : replaces_assignment_id
```

Alcance: solo las claves foráneas declaradas en la [migración de matrícula](../../backend/database/migrations/2026_10_07_000003_create_student_enrollments.php) y la [de asignación docente](../../backend/database/migrations/2026_10_07_000004_create_teaching_assignments.php). Para regenerar el fragmento, extraiga de cada `up()` las relaciones `foreignId()->constrained()` requeridas y la restricción compuesta de sección; incluya el reemplazo opcional único de asignación como cero o uno en ambos extremos. No es un esquema completo ni una consulta a una instancia activa.

| Registro | Significado y restricciones |
| --- | --- |
| `student_enrollments` | Vincula identidad retenida del estudiante con periodo, grado y sección. Admite `active`, `transferred` y `closed`; un índice único admite como máximo una matrícula activa por estudiante y periodo. |
| `teaching_assignments` | Vincula identidad retenida del docente y entrada curricular con periodo, grado y sección. Admite `planned`, `active` y `closed`; un reemplazo puede apuntar a una asignación anterior. |

## Contratos HTTP y cliente

El [despachador PHP](../../backend/routes/academic.php) localiza el controlador; el [cliente académico](../../frontend/src/features/academic-foundation/api.ts) y sus [decodificadores](../../frontend/src/features/academic-foundation/contracts.ts) definen las expectativas del navegador. Para sus solicitudes JSON, `createAcademicClient` envía credenciales del mismo origen, cabecera CSRF cuando hay cuerpo y decodifica el sobre `data`. Distingue error HTTP de respuesta ausente o inválida y no reejecuta silenciosamente una escritura. Esto describe ese cliente, no todos los endpoints de EVAL.

`decimalId` acepta cadenas decimales positivas y limita su valor al máximo entero sin signo de 64 bits; `exact` rechaza campos extra o faltantes. `historicalSubmission` valida que periodo, grado y sección de matrícula y asignación coincidan. La validación de contrato no otorga autorización; esta corresponde al servidor.

### Catálogo acotado a los flujos de esta sección

| Método y ruta | Uso | Fuente |
| --- | --- | --- |
| GET `/auth/session` | Estado y token CSRF de sesión | [autenticación](../../backend/app/Infrastructure/Authentication/LocalSessionAuthentication.php) |
| POST `/auth/login`, `/auth/qr-login`, `/auth/pin-login` | Inicio de sesión; QR/PIN para estudiantes en la red escolar | [sesión](../../backend/app/Infrastructure/Authentication/LocalSessionAuthentication.php), [acceso rápido](../../backend/app/Infrastructure/Authentication/StudentQuickLogin.php) |
| GET `/academic/history` | Historial por tipo y cursor opcional | [cliente](../../frontend/src/features/academic-foundation/api.ts) |
| GET/POST `/education/courses/{id}/activities` | Listar o publicar actividades | [controlador](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php) |
| GET/POST `/education/activities/{id}/deliveries` | Listar o entregar; POST admite multipart y archivo opcional | [controlador](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php) |
| GET/POST `/education/deliveries/{id}/assessments` | Historial o creación de evaluación | [controlador](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php) |
| POST `/academic/materials/{id}/replace-file` | Reemplazar archivo multipart con revisión esperada | [controlador](../../backend/app/Http/Controllers/Academic/MaterialController.php) |
| GET `/academic/materials/{id}/file`, `/education/versions/{id}/file` | Archivo autorizado de material o versión de entrega | [material](../../backend/app/Http/Controllers/Academic/MaterialController.php), [entrega](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php) |

Esta tabla resume los flujos de la sección. El [catálogo HTTP](catalogo-http.md) enumera las muestras por método y patrón de la matriz, sus exclusiones y variantes identificadas fuera de ella, con límites y pasos de regeneración. Los identificadores representan enteros positivos decimales; las reglas de roles y alcance se aplican además de la coincidencia de ruta.

### Errores observables

En [FoundationController](../../backend/app/Http/Controllers/Academic/FoundationController.php), `unauthenticated` corresponde a 401; `forbidden` y `actor_inactive` a 403; `not_found` y objetivos bloqueados ausentes a 404; `invalid_input` e `invalid_file`, entre otros, a 422; fallas de almacenamiento, base de datos o resultado incierto de transacción a 503; el resto se mapea a 409. La autenticación usa 419 `csrf_mismatch`, 401 `invalid_credentials` y 429 `too_many_attempts`; `invalid_response` y `transport_unavailable` son categorías del cliente académico, no necesariamente respuestas del servidor. En resultado incierto no se debe asumir que la escritura falló ni reintentar automáticamente.

No se identificó un generador OpenAPI en los archivos inventariados para esta vista; aquí no se presenta un contrato API generado.

## Preguntas abiertas

- TBD (responsable: mantenedores de EVAL): ¿cuál es el uso soportado, si existe, del [esquema independiente `aula-php`](../../aula-php/database/schema.sql)? No se usa como evidencia del diagrama anterior.
- TBD (responsable: mantenedores de EVAL): ¿debe EVAL publicar un contrato API y, de ser así, desde qué fuente del servidor se genera?
