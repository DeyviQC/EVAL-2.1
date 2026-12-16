---
title: Estrategia de pruebas y evidencia
owner: TBD
sources:
  - .github/workflows/ci.yml
  - backend/tests/Feature/Academic/AcceptanceTransferRaceTest.php
  - backend/tests/Feature/Academic/AcademicWriteTransactionTest.php
  - frontend/tests/e2e/smoke.spec.ts
  - frontend/tests/e2e/accessibility.spec.ts
  - docs/local-development.md
verified: 2292392
status: current
---

# 7–8. Pruebas, CI y demostración

**Inventario de pruebas.** Los [Resultados de esta ejecución](evidencia.md) se registran por separado; este inventario describe casos existentes, no afirma que hayan pasado en esta ejecución.

| Nivel | Ejemplos de fuentes | Qué comprueban o cubren |
| --- | --- | --- |
| Unidad PHP | `backend/tests/Unit/Academic/`, `backend/tests/Unit/Runtime/` | Autorización, límites temporales, integridad, configuración y respuestas; no equivalen a recorrido real. |
| Integración académica | [Transacciones](../../backend/tests/Feature/Academic/AcademicWriteTransactionTest.php), [carrera aceptación/traslado](../../backend/tests/Feature/Academic/AcceptanceTransferRaceTest.php) | Rollback de estado, ordinal y eventos; ambos órdenes de aceptación/traslado, cierre y ruta original. Requiere entorno adecuado. |
| HTTP y autenticación | `backend/tests/Feature/Academic/AcademicPolicyHttpTest.php`, `PersistedAcademicPolicyHttpTest.php`, `backend/tests/Feature/Authentication/` | Políticas por rol, persistencia y sesión; distinguir fixtures de integración persistida. |
| Frontend | `frontend/src/features/academic-foundation/*.test.ts(x)` | Contratos, navegación y renderizado por funcionalidad; no sustituyen autorización del servidor. |
| Navegador | [smoke](../../frontend/tests/e2e/smoke.spec.ts), [accesibilidad](../../frontend/tests/e2e/accessibility.spec.ts), `frontend/tests/e2e/academic-foundation.spec.ts` | Smoke inicia y cierra sesión para cuatro roles y verifica rechazo 403 a estudiante; axe revisa pantallas seleccionadas. No demuestra todos los flujos ni conformidad integral. |

## Ejemplos de fallos y concurrencia

- **Rollback:** `testEventFailureRollsBackStateOrdinalAndEarlierEvent` introduce un evento inválido después de renombrar un grado; [la prueba](../../backend/tests/Feature/Academic/AcademicWriteTransactionTest.php) espera `integrity_conflict`, nombre y ordinal originales y ningún evento persistido.
- **Carrera:** [la prueba de aceptación y traslado](../../backend/tests/Feature/Academic/AcceptanceTransferRaceTest.php) comprueba ambos órdenes: si se acepta primero se conserva la matrícula original; si se traslada primero se rechaza con `scope_mismatch` y no se crea referencia de entrega. Son aserciones de código, no resultados de esta ejecución.

## Integración continua

[CI](../../.github/workflows/ci.yml) define cuatro trabajos: frontend (typecheck, tests, build); gates graduales de archivos modificados y matriz de permisos; backend con MySQL aislado, unidad, análisis, migraciones y verificador de servidor; smoke con navegador Chromium y axe. Los nombres de pasos contienen conteos históricos: no son un conteo actualizado ni evidencia de ejecución de esta guía.

## Ejecución aislada y límites

Consultar [desarrollo local](../local-development.md) y el [runtime aislado](../../backend/dev-runtime/README.md) para prerrequisitos, configuración y verificadores. Las pruebas con escritura y navegador requieren datos sintéticos, almacenamiento y base aislados; nunca apuntar a `eval_institucional`. Confirmar puerto, propietario y base antes de iniciar cualquier servicio; no sustituir aislamiento ausente por datos escolares. Las instrucciones de CI no autorizan reproducir aprovisionamiento sobre un servidor existente.

Consultar [Resultados de esta ejecución](evidencia.md) para comandos, resultados y omisiones observados; la existencia de casos en el inventario no prueba que se hayan ejecutado. Las capturas deben ser de demostración con datos ficticios y sin credenciales ni información personal; quedan pendientes de la coordinación. Un resultado anterior se identifica como histórico y no demuestra aceptación actual.
