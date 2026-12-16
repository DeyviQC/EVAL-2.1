---
title: Escalabilidad de la aplicación EVAL
owner: TBD
sources:
  - deploy/windows/eval-supervisor.ps1
  - backend/public/index.php
  - docs/pruebas/carga/phase-2-local-results.md
  - backend/dev-runtime/upstream-pool.mjs
  - backend/dev-runtime/file-offload.mjs
  - deploy/windows/EvalServer.psm1
  - deploy/windows/install-iis.ps1
verified: 2292392
status: current
---

# 10. Escalabilidad de la aplicación

> La base identifica el código revisado; las mediciones citadas son históricas y no una nueva prueba ni aceptación escolar.

## Trayecto y capacidad

```mermaid
flowchart LR
    B[Navegadores en LAN] --> W[Servidor web]
    W --> P[PHP y autorización]
    P --> D[(MySQL)]
    P --> F[Archivos locales]
    W -. modo Node: archivo autorizado .-> F
```

React se distribuye al navegador; las peticiones académicas siguen llegando al servidor PHP y MySQL. **Inferencia:** servir activos estáticos reduce trabajo de generación de vistas en el servidor, pero no elimina el costo de API, red, almacenamiento o consultas. La alternativa [IIS/FastCGI](../../backend/public/index.php) no es el mismo runtime que el [proxy Node supervisado](../../deploy/windows/eval-supervisor.ps1).

En modo Node, el [pool](../../backend/dev-runtime/upstream-pool.mjs) asigna una petición a la vez por worker PHP, usa el primero libre y una cola FIFO para las demás. [EvalServer.psm1](../../deploy/windows/EvalServer.psm1) valida `EVAL_WORKERS` entre 1 y 32; es un límite de configuración, no una capacidad garantizada de alumnos. Más workers compiten por CPU, memoria, disco y MySQL; la cola puede crecer bajo sobrecarga. **Inferencia:** dimensionar requiere medir mezcla de tráfico y hardware, no multiplicar usuarios por workers.

Tras la autorización PHP, el [offload Node](../../backend/dev-runtime/file-offload.mjs) transmite archivos de raíces permitidas, libera el worker y admite un rango de bytes y HEAD. El [informe](../pruebas/carga/phase-2-local-results.md) describe la clave del proxy y el retorno a PHP cuando no puede transmitir. No atribuir este mecanismo a IIS. El [instalador IIS](../../deploy/windows/install-iis.ps1) configura FastCGI con `maxInstances` igual al máximo entre 4 y `EVAL_WORKERS`; esto tampoco demuestra capacidad real.

## Evidencia de carga, no resultado vigente

En la [medición local de fase 2](../pruebas/carga/phase-2-local-results.md), k6 y servidor compartieron laptop y `eval_carga` desechable. La mezcla incluyó 120 entregas de 5 MB a dos por segundo, 30 visualizaciones de video de 100 MB y 120 estudiantes navegando; el escenario de navegación genera cantidades de solicitudes variables. La línea base registró p95 de entrega 4.344,9 ms y primer byte de video 4.682,6 ms; salió 99 por superar 2 s. Con pool y offload, 8 workers registraron 1.212 ms y 668 ms respectivamente, API 707 ms, cero errores y salida 0. Son ejecuciones diferentes, no una promesa de mejora en cualquier entorno. El informe descarta las pruebas con batería porque el equipo redujo su rendimiento.

**Para la exposición, compará las dos corridas consecutivas con el mismo conjunto de datos, 8 workers y la laptop conectada a la corriente.** El percentil 95 (p95) indica el tiempo que no superó el 95 % de las observaciones de cada categoría.

| Revisión | Entrega p95 | Primer byte de video p95 | API p95 | Solicitudes/s | Errores |
| --- | ---: | ---: | ---: | ---: | ---: |
| Antes de las correcciones (`5625b1c`) | 315 ms | 154 ms | 59 ms | 148,3 | 0 |
| Con las correcciones posteriores | 260 ms | 138 ms | 47 ms | 152,5 | 0 |

Fuente: [comparación con alimentación de red](../pruebas/carga/phase-2-local-results.md). Los 47 ms corresponden a solicitudes a la API, no al tiempo de una consulta SQL. No se atribuye esta medición histórica al commit de la presentación.

No hay evidencia aquí de capacidad simultánea escolar, WLAN de tablets, IIS ni servicio vigente. **Propuesta:** acordar carga, hardware, energía y umbrales; medir en entorno aislado autorizado sin usar `eval_institucional`, y registrar percentiles, errores y uso de recursos. La [escalabilidad de BD](escalabilidad-bd.md) aborda el límite de escrituras; [operación](operacion.md) trata la aceptación y recuperación.
