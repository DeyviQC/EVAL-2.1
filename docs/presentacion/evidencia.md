---
title: EVAL — evidencia de pruebas para la sustentación
owner: TBD
sources:
  - frontend/package.json
  - frontend/tests/**
  - frontend/src/**
  - backend/phpunit.xml
  - backend/tests/Unit/**
  - backend/app/**
  - backend/dev-runtime/tests/permission-matrix.test.mjs
  - scripts/ci/gates.test.mjs
  - .github/workflows/ci.yml
verified: 2292392
status: current
---

# Qué se probó para esta presentación

**Corte del 15 de diciembre de 2026, código base `2292392`.** Los resultados corresponden a esta ejecución local en Windows, no al servidor del colegio. La copia contenía cambios locales previos en `manage-dev.ps1`; no se modificó ese archivo para la presentación.

| Comprobación | Resultado observado | Qué no demuestra |
| --- | --- | --- |
| [Pruebas del cliente](../../frontend/package.json) | 319 de 319, sin omisiones. | No equivale a 319 recorridos en navegador. |
| Tipos y compilación | `npm --prefix frontend run build` terminó con código 0. | No es lint ni prueba de usabilidad. |
| [PHPUnit Unit](../../backend/phpunit.xml) | 110 pruebas y 335 aserciones correctas con PHP 8.4.26 y PHPUnit 12.5.38. | No prueba el funcionamiento de MySQL ni de la WLAN. |
| [Controles de CI](../../scripts/ci/gates.test.mjs) y [matriz de permisos](../../backend/dev-runtime/tests/permission-matrix.test.mjs) | 8 de 8. La primera ejecución omitió 2 por no encontrar PHP; con `EVAL_PHP` apuntando al ejecutable portátil pasaron las 8. | Verificar que cada ruta tenga una fila no demuestra el cumplimiento efectivo de todos los permisos. |
| Inventario de Playwright | 25 casos en 3 archivos: 11 de base académica, 9 de accesibilidad y 5 de recorridos básicos. | Listar los casos no los ejecuta. |

## Cómo reproducir las comprobaciones anteriores

Desde la raíz y con las dependencias preparadas según [desarrollo local](../local-development.md). El contenedor de dependencias de PHP de esta copia está en `.local/runtime`; se usó el [lanzador del repositorio](../../backend/scripts/local.ps1), que configura el proveedor de dependencias del [arranque de PHP](../../backend/bootstrap.php).

```powershell
npm --prefix frontend test
npm --prefix frontend run build
./backend/scripts/local.ps1 -Command php -Arguments @(".local/runtime/vendor/phpunit/phpunit/phpunit", "-c", "backend/phpunit.xml", "--testsuite", "Unit")
$env:EVAL_PHP = (Resolve-Path .local/runtime/php/php.exe).Path
node --test scripts/ci/gates.test.mjs backend/dev-runtime/tests/permission-matrix.test.mjs
npm --prefix frontend run test:e2e:list
```

## Integración y navegador: ejecución pendiente

El comando `./backend/scripts/local.ps1 -Command test -Unit U11` terminó con código 1 en la comprobación del proceso MySQL, antes de entrar a PHPUnit. El proceso registrado ya no existía. Tampoco se encontró el directorio de `eval_u11_test` en el almacenamiento local de MySQL. No se crearon esquemas ni se cambió el destino de la prueba.

El [entorno HTTPS aislado](../../backend/dev-runtime/README.md) requiere MySQL propio y, para los casos de navegador, Chromium y la activación explícita de la prueba. En esta copia no apareció Chromium en la ruta predeterminada de Playwright ni en la [ruta documentada para U12](../pruebas/historico/u12-browser-verification.md). El comando de inventario no reemplaza al ejecutor.

**Para cerrar la evidencia:** disponer de un entorno desechable preparado para la [suite U11](../../backend/phpunit.u11.xml), comprobar el destino y el navegador, y ejecutar los verificadores con datos sintéticos. Registrar qué casos se ejecutaron y cuáles se omitieron. No se obtuvieron capturas nuevas por rol ni un resultado nuevo de axe. Las capturas privadas no se incorporan al repositorio; véase [desarrollo local](../local-development.md).

**Fuera de esta ejecución:** no se probaron la WLAN del colegio, tablets físicas, el servidor institucional, restauraciones ni carga nueva. Los [resultados locales de carga](../pruebas/carga/phase-2-local-results.md) son evidencia histórica y no certifican el despliegue escolar.
