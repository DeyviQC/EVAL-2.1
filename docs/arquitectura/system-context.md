---
title: EVAL — contexto del sistema y contenedores
owner: TBD
sources:
  - AGENTS.md
  - frontend/src/main.tsx
  - frontend/src/features/academic-foundation/api.ts
  - backend/app/Http/EvalHttpApplication.php
  - backend/routes/academic.php
  - backend/database/migrations/**
verified: 2292392
status: current
---

# Contexto del sistema y contenedores

EVAL apoya la administración escolar, la enseñanza y el trabajo del estudiante. Las actividades esenciales del aula están diseñadas para la LAN/WLAN escolar sin Internet externo, siempre que servidor, red y energía estén disponibles. EVAL no reemplaza a SIAGIE. Son restricciones del proyecto, no evidencia de funcionamiento en el colegio ([reglas](../../AGENTS.md)).

## Contexto C4

```mermaid
flowchart LR
    direccion["Dirección"] -->|Supervisa la operación académica| sistema["EVAL: plataforma educativa escolar"]
    docente["Docente"] -->|Gestiona cursos asignados y evalúa actividades| sistema
    estudiante["Estudiante"] -->|Consulta recursos y entrega trabajos| sistema
```

El [despachador académico](../../backend/routes/academic.php) separa informes, supervisión, materiales y actividades. Las [reglas](../../AGENTS.md) delimitan grado, sección y asignación docente. El diagrama muestra usuarios principales, no una matriz completa de permisos.

## Contenedores y almacenamiento

```mermaid
flowchart LR
    usuario["Usuario escolar"] -->|Utiliza la interfaz en el navegador| web
    subgraph sistema["EVAL"]
        web["Cliente: React y TypeScript"] -->|Envía peticiones HTTPS al mismo origen| api["Aplicación HTTP: PHP y Laravel"]
        api -->|Lee y escribe el estado académico| db[("MySQL")]
        api -->|Accede a materiales y entregas autorizados| archivos["Archivos locales"]
    end
```

- **Navegador:** [`main.tsx`](../../frontend/src/main.tsx) monta `SessionShell`; [`createAcademicClient`](../../frontend/src/features/academic-foundation/api.ts) envía solicitudes académicas al mismo origen.
- **Servidor:** [`EvalHttpApplication`](../../backend/app/Http/EvalHttpApplication.php) compone la aplicación HTTP Laravel y obtiene la conexión de datos. El [despachador](../../backend/routes/academic.php) pasa las peticiones autenticadas a controladores y crea adaptadores locales para archivos.
- **Persistencia:** las [migraciones Laravel](../../backend/database/migrations/) definen registros relacionales. Materiales y entregas tienen almacenamiento de archivos diferenciado; consulte [datos y contratos](data-and-contracts.md).

La entrada HTTP cambia según el [despliegue](deployment-variants.md). El acceso externo docente opcional no es prerrequisito para el aula.

## Límites de confianza

El navegador y sus entradas no son autoridad: la sesión y el alcance se verifican en el servidor. En el modo Node, el proxy local y su upstream tienen una frontera protegida; en IIS se usa otra entrada. Los archivos no se publican como directorio genérico: el controlador autoriza antes de responder. El acceso docente externo añade una frontera Access separada; no sustituye la sesión local. Véanse [aplicación HTTP](../../backend/app/Http/EvalHttpApplication.php), [despachador](../../backend/routes/academic.php) y [respuesta de archivo](../../backend/app/Http/StoredFileResponse.php).

## Preguntas abiertas

- TBD (responsable: mantenedores de EVAL): ¿quién es dueño de esta vista y revisa cambios en el límite del sistema?
