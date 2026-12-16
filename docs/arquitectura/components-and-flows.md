---
title: EVAL — componentes y flujos
owner: TBD
sources:
  - frontend/src/main.tsx
  - frontend/src/features/academic-foundation/api.ts
  - frontend/src/features/academic-foundation/contracts.ts
  - frontend/src/features/academic-foundation/SessionShell.tsx
  - frontend/src/features/academic-foundation/session.ts
  - frontend/src/features/academic-foundation/activities.ts
  - backend/app/Application/Academic/Commands/DeliveryAssessment.php
  - backend/app/Http/EvalHttpApplication.php
  - backend/routes/academic.php
  - backend/app/Http/Controllers/Academic/ActivityDeliveryController.php
  - backend/app/Http/Controllers/Academic/MaterialController.php
  - backend/app/Http/Controllers/Academic/FoundationController.php
  - backend/app/Infrastructure/Authentication/LocalSessionAuthentication.php
  - backend/app/Infrastructure/Authentication/StudentQuickLogin.php
  - backend/app/Infrastructure/Persistence/Academic/AcademicWriteTransaction.php
  - backend/app/Infrastructure/Persistence/Academic/LocalMaterialStorage.php
  - backend/app/Http/StoredFileResponse.php
  - docs/operaciones/subdominio-docente.md
verified: 2292392
status: current
---

# Componentes y flujos

La [entrada del navegador](../../frontend/src/main.tsx) monta el shell de sesión. En el servidor, [`EvalHttpApplication`](../../backend/app/Http/EvalHttpApplication.php) compone el kernel Laravel, autenticación local y [despachador académico](../../backend/routes/academic.php). El despachador entrega el actor autenticado al controlador elegido y rechaza las mutaciones de negocio del rol director antes de llegar a un controlador.

## Capacidades académicas

> Inferencia: estos grupos son capacidades visibles en el despachador y el cliente, no productos desplegados por separado. OpenSpec registra los diseños y límites de aprobación.

| Capacidad | Puntos de entrada en esta copia |
| --- | --- |
| Configuración académica e historial | `FoundationController` como destino por defecto; matrícula, asignación e historial en el [cliente](../../frontend/src/features/academic-foundation/api.ts). |
| Calendarios y semanas de curso | `SchoolCalendarController`, `CourseWeeksController` y `ResourceWeekController`. |
| Materiales y supervisión | `MaterialController` y `MaterialObservationsController`. |
| Actividades, entregas y revisión | `ActivityDeliveryController` para `/education/`; véanse los diseños de [actividad y entrega](../../openspec/changes/activity-delivery/design.md) y [evaluación](../../openspec/changes/delivery-assessment/design.md). |
| Informes y notificaciones | `ClassroomReportController` y `AcademicNotificationsController`. |
| Cuentas locales y acceso estudiantil | `LocalAccountController` y `StudentAccessController`. |

## Componentes y paquetes

```mermaid
flowchart LR
    subgraph Browser["Frontend: navegador"]
      Entry["main.tsx"] --> Shell["SessionShell"]
      Shell --> Client["createAcademicClient"]
      Client --> Contract["contracts.ts: decodificadores"]
    end
    subgraph Server["Backend: PHP"]
      App["EvalHttpApplication"] --> Auth["LocalSessionAuthentication"]
      Auth --> Dispatch["routes/academic.php"]
      Dispatch --> Controllers["Controladores HTTP"]
      Controllers --> Commands["Application: comandos y consultas"]
      Commands --> Domain["Domain / Policies"]
      Commands --> Persistence["Infrastructure: transacción y archivos"]
    end
    Client -->|HTTPS mismo origen| App
    Persistence --> DB[("MySQL")]
    Persistence --> Files["Archivos"]
```

Los nombres indican dependencias y agrupaciones visibles, no procesos separados; el esquema simplifica llamadas internas. Fuente: [entrada](../../frontend/src/main.tsx), [cliente](../../frontend/src/features/academic-foundation/api.ts), [despachador](../../backend/routes/academic.php) y [controlador de actividades](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php).

### Detalle frontend

```mermaid
flowchart LR
    Main["main.tsx"] --> Shell["SessionShell"]
    Shell --> Session["session.ts: cliente y controlador"]
    Shell --> Navigation["navigation.ts"]
    Shell --> Courses["MyCourses"]
    Shell --> Workspace["ActivityWorkspace / StudentTasksWorkspace"]
    Shell --> Academic["api.ts: cliente académico"]
    Shell --> Activities["activities.ts: cliente de actividades"]
    Shell --> Materials["materials.ts: cliente de materiales"]
    Courses --> Academic
    Courses --> Materials
    Workspace --> Activities
    Academic --> Contracts["contracts.ts"]
    Activities --> Contracts
    Session --> Contracts
```

El [shell](../../frontend/src/features/academic-foundation/SessionShell.tsx) crea clientes y los proporciona a los espacios de trabajo. [Sesión](../../frontend/src/features/academic-foundation/session.ts) mantiene CSRF en memoria; [actividades](../../frontend/src/features/academic-foundation/activities.ts) usa JSON o multipart y gestiona escrituras de resultado incierto. La interfaz no decide la autorización del servidor.

### Detalle backend y paquetes

```mermaid
flowchart LR
    HTTP["Http: EvalHttpApplication"] --> Gate["Http: ExternalTeacherGate"]
    HTTP --> Auth["Infrastructure/Authentication: sesión"]
    Auth --> Router["routes/academic.php"]
    Router --> C["Http/Controllers: ActivityDeliveryController"]
    C --> A["Application/Academic/Commands: DeliveryAssessment"]
    A --> TX["Infrastructure/Persistence/Academic: AcademicWriteTransaction"]
    TX --> Guard["Domain/Academic: AcademicWriteGuard"]
    TX --> Locks["AcademicLockSet y LockedAcademicContext"]
    TX --> Events["LifecycleEventWriter"]
    C --> Storage["LocalMaterialStorage"]
    C --> File["Http: StoredFileResponse"]
    TX --> DB[("MySQL")]
    Storage --> Disk["Archivos locales"]
```

Este ejemplo relaciona paquetes y dependencias concretas de evaluación y archivos; no atribuye todas las escrituras a ese comando. Fuentes: [composición HTTP](../../backend/app/Http/EvalHttpApplication.php), [controlador](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php), [evaluación](../../backend/app/Application/Academic/Commands/DeliveryAssessment.php) y [transacción](../../backend/app/Infrastructure/Persistence/Academic/AcademicWriteTransaction.php).

## Clases y contratos

```mermaid
classDiagram
    class EvalHttpApplication
    class LocalSessionAuthentication {
      +handle(request, next)
    }
    class StudentQuickLogin {
      +handles(path)
      +handle(request, guard, session, provider)
    }
    class ActivityDeliveryController {
      +handle(request, actor)
    }
    class MaterialController {
      +handle(request, actor)
    }
    class DeliveryAssessment {
      +assess(actor, id, input)
      +history(actor, id, after)
    }
    class AcademicWriteTransaction {
      +execute(actorId, discover, validate, mutate)
      +trace()
    }
    class AcademicLockSet
    class LifecycleEventWriter
    class LocalMaterialStorage {
      +finalize(source)
      +locate(material)
      +verify(material)
      +release(key, lock)
    }
    class StoredFileResponse {
      +make(request, path, row, disposition, fallbackName, csp)
    }
    EvalHttpApplication --> LocalSessionAuthentication : compone
    LocalSessionAuthentication --> StudentQuickLogin : delega
    ActivityDeliveryController --> DeliveryAssessment : crea
    DeliveryAssessment --> AcademicWriteTransaction : ejecuta escritura
    AcademicWriteTransaction --> AcademicLockSet : adquiere bloqueos
    AcademicWriteTransaction --> LifecycleEventWriter : registra eventos
    ActivityDeliveryController --> LocalMaterialStorage : usa
    MaterialController --> LocalMaterialStorage : usa
    ActivityDeliveryController --> StoredFileResponse : responde archivo
    MaterialController --> StoredFileResponse : responde archivo
```

`AcademicWriteTransaction` exige MySQL y una transacción de nivel superior; bloquea el guard, descubre y vuelve a descubrir el conjunto de bloqueo, valida, asigna la frontera, muta y registra eventos antes de confirmar. Solo reintenta errores previstos tras rollback confirmado, hasta tres intentos; un resultado de commit o rollback incierto se informa sin asumir éxito o fracaso. Este mecanismo compartido no implica que todos los métodos sean transaccionales. `LocalMaterialStorage` verifica hash completo en `verify`, mientras `locate` comprueba existencia, enlace y tamaño. Véanse [transacción](../../backend/app/Infrastructure/Persistence/Academic/AcademicWriteTransaction.php), [evaluación](../../backend/app/Application/Academic/Commands/DeliveryAssessment.php) y [almacenamiento](../../backend/app/Infrastructure/Persistence/Academic/LocalMaterialStorage.php).

```mermaid
classDiagram
    class AcademicClient {
      +history(kind, decode, after)
      +createEnrollment(input)
      +submissionAdmission(input)
    }
    class AcademicApiError {
      +category
      +status
      +correlationId
      +outcomeUnknown
      +automaticRetry
    }
    class contracts {
      +exact(value, fields, optional)
      +decimalId(value)
      +historicalSubmission(value)
    }
    AcademicClient --> AcademicApiError : errores de transporte y respuesta
    AcademicClient --> contracts : valida y decodifica
```

`submissionAdmission` es un endpoint reservado que no persiste actualmente una entrega; no confundirlo con `/education/`. Los métodos y campos anteriores son contratos de código, no una API pública nueva ([cliente](../../frontend/src/features/academic-foundation/api.ts), [contratos](../../frontend/src/features/academic-foundation/contracts.ts)).

## Ejemplo: lectura de historial académico

El método `history()` del cliente acepta historial de matrículas o asignaciones y cursor opcional. El flujo describe transporte y despacho; no supone que cada rol pueda consultar cualquier registro.

```mermaid
sequenceDiagram
    participant UI as Cliente académico
    participant App as Aplicación HTTP
    participant Auth as Autenticación local
    participant Read as FoundationController
    UI->>App: GET /academic/history
    App->>Auth: Autenticar solicitud
    alt Rechazo de autenticación
        Auth-->>UI: Error HTTP
    else Actor autenticado
        Auth->>Read: Despachar con actor
        Read-->>UI: Respuesta JSON
    end
    Note over UI: Decodificar data o mostrar error, sin reintento automático
```

JSON malformado o sobre inválido produce `invalid_response`; una falla de transporte produce `transport_unavailable`. Véase [datos y contratos](data-and-contracts.md).

## Secuencias de los recorridos principales

Las respuestas de negocio y sus categorías dependen de validación y permisos; los diagramas son resúmenes, no una especificación exhaustiva. Fuentes: [autenticación](../../backend/app/Infrastructure/Authentication/LocalSessionAuthentication.php), [acceso rápido](../../backend/app/Infrastructure/Authentication/StudentQuickLogin.php), [actividades](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php), [materiales](../../backend/app/Http/Controllers/Academic/MaterialController.php), [respuesta de archivo](../../backend/app/Http/StoredFileResponse.php) y [acceso docente externo](../operaciones/subdominio-docente.md).

### 1. Inicio de sesión y CSRF

```mermaid
sequenceDiagram
    participant B as Navegador
    participant A as Autenticación
    B->>A: GET /auth/session
    A-->>B: Estado y csrf_token
    B->>A: POST /auth/login con X-CSRF-TOKEN
    alt CSRF inválido
        A-->>B: 419 csrf_mismatch
    else Credenciales inválidas
        A-->>B: 401 invalid_credentials
    else Credenciales aceptadas
        A-->>B: Sesión y nuevo csrf_token
    end
```

### 2. QR o PIN estudiantil

```mermaid
sequenceDiagram
    participant B as Navegador escolar
    participant A as Autenticación
    participant Q as StudentQuickLogin
    B->>A: POST /auth/qr-login o /auth/pin-login con CSRF
    A->>Q: Procesar acceso rápido
    alt Origen no escolar
        Q-->>B: 403 school_network_required
    else Credencial inválida o límite alcanzado
        Q-->>B: 401 invalid_credentials o 429 too_many_attempts
    else Acceso aceptado
        Q-->>B: Sesión autenticada
    end
```

### 3. Publicar actividad

```mermaid
sequenceDiagram
    participant D as Docente
    participant C as ActivityDeliveryController
    participant S as ActivityDelivery
    D->>C: POST /education/courses/id/activities
    C->>S: write publish con actor y datos
    alt Entrada o autorización rechazada
        S-->>D: Error de negocio
    else Publicación aceptada
        S-->>C: Resultado
        C-->>D: 201 data
    end
```

### 4. Entregar archivo

```mermaid
sequenceDiagram
    participant E as Estudiante
    participant C as ActivityDeliveryController
    participant S as ActivityDelivery y almacenamiento
    E->>C: POST /education/activities/id/deliveries multipart
    alt Archivo cargado inválido
        C-->>E: invalid_file
    else Entrada aceptada por controlador
        C->>S: write submit con actor y archivo opcional
        alt Permiso o almacenamiento falla
            S-->>E: Error de negocio o infraestructura
        else Entrega aceptada
            S-->>C: Resultado
            C-->>E: 201 data
        end
    end
```

### 5. Evaluar entrega

```mermaid
sequenceDiagram
    participant D as Docente
    participant C as ActivityDeliveryController
    participant S as DeliveryAssessment
    D->>C: POST /education/deliveries/id/assessments JSON
    C->>S: assess con actor y datos
    alt Validación o permiso falla
        S-->>D: Error de negocio
    else Evaluación aceptada
        S-->>C: Resultado
        C-->>D: 201 data
    end
```

### 6. Reemplazar material

```mermaid
sequenceDiagram
    participant D as Docente
    participant C as MaterialController
    participant M as MaterialFiles
    D->>C: POST /academic/materials/id/replace-file multipart
    alt Archivo inválido
        C-->>D: invalid_file
    else Archivo válido
        C->>M: replace con revisión esperada y actor
        alt Conflicto o rechazo
            M-->>D: Error de negocio
        else Reemplazo aceptado
            M-->>C: Resultado
            C-->>D: 201 data
        end
    end
```

### 7. Escritura denegada a dirección

```mermaid
sequenceDiagram
    participant D as Dirección
    participant A as Autenticación
    participant R as Despachador
    participant C as Controlador
    D->>A: Solicitud de negocio con método distinto de GET o HEAD
    alt Sesión o CSRF inválido
        A-->>D: Rechazo de autenticación
    else Actor director autenticado
        A->>R: Entregar actor
        R-->>D: 403 forbidden
        Note over R,C: No se invoca el controlador de negocio
    end
```

### 8. Docente externo mediante Access

```mermaid
sequenceDiagram
    participant D as Docente externo
    participant A as Cloudflare Access y túnel
    participant G as ExternalTeacherGate
    participant S as Sesión local
    D->>A: Solicitar subdominio docente
    A->>G: Petición con token Access
    alt Token ausente o inválido
        G-->>D: 403 access_required
    else Token válido y ruta permitida
        G->>S: Continuar autenticación local docente
        alt Credenciales o rol no admitidos
            S-->>D: Rechazo de sesión
        else Sesión docente válida
            S-->>D: Respuesta de la aplicación
        end
    else Ruta fuera de la lista permitida
        G-->>D: 404
    end
```

### 9. Descarga delegada al proxy

```mermaid
sequenceDiagram
    participant B as Navegador
    participant P as Proxy Node
    participant C as Controlador PHP
    participant F as Archivo local
    B->>P: GET archivo
    P->>C: Solicitud protegida con indicador offload
    alt Sin permiso o archivo no disponible
        C-->>P: Error, no entrega ruta
        P-->>B: Error
    else Archivo autorizado y offload válido
        C-->>P: Cabecera interna con ruta autorizada
        P->>F: Leer bytes
        P-->>B: Archivo o rango
    end
```

Sin clave válida para offload, PHP entrega el archivo directamente; una coincidencia ETag puede producir 304. La autorización ocurre antes de la respuesta de archivo. No extrapolar el offload Node a IIS.

Véanse el [diseño original de fundamentos académicos](../../openspec/changes/academic-foundation/design.md) y el [árbol de cambios OpenSpec](../../openspec/changes/) para diseños y decisiones posteriores.
