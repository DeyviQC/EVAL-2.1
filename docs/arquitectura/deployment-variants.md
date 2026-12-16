---
title: EVAL — variantes de despliegue
owner: TBD
sources:
  - AGENTS.md
  - backend/dev-runtime/README.md
  - backend/app/Http/EvalHttpApplication.php
  - backend/public/index.php
  - deploy/windows/eval-supervisor.ps1
  - deploy/windows/install-iis.ps1
  - docs/operaciones/fase-1-servidor-produccion.md
  - docs/operaciones/servidor-siempre-encendido.md
  - docs/operaciones/subdominio-docente.md
verified: 2292392
status: current
---

# Variantes de despliegue

Este mapa orienta hacia cada guía. La existencia de un instalador, una comprobación aislada exitosa o un traspaso fechado no demuestra operación escolar actual.

| Variante o procedimiento | Entrada y alcance | Guía |
| --- | --- | --- |
| Desarrollo local | La pila local documentada usa `eval_dev`. El runtime HTTPS Node y PHP tiene su propia frontera de desarrollo y prueba. | [Desarrollo local](../local-development.md) y [runtime HTTPS aislado](../../backend/dev-runtime/README.md). |
| Supervisor Windows con Node | El [supervisor](../../deploy/windows/eval-supervisor.ps1) administra MySQL, workers PHP y proxy HTTPS en modo Node. | [Servidor siempre encendido](../operaciones/servidor-siempre-encendido.md). |
| IIS con PHP FastCGI | El [instalador IIS](../../deploy/windows/install-iis.ps1) cambia el modo de servicio web; la [entrada pública PHP](../../backend/public/index.php) llama a la aplicación HTTP compartida. La guía distingue verificación de código en portátil, instalación y comprobaciones escolares. | [Guía IIS](../operaciones/fase-1-servidor-produccion.md). |
| Transferencia y aceptación LAN | Procedimiento de transferencia y aceptación, no otra variante de runtime ni prueba de despliegue. | La aceptación escolar requiere evidencia y autorización propias; la existencia de documentación local no la demuestra. |

## Vistas de despliegue

```mermaid
flowchart LR
    subgraph LAN["LAN/WLAN escolar — límites y aceptación por verificar"]
      B["Navegador"] -->|HTTPS| N["Proxy Node HTTPS"]
      N -->|upstream local protegido| P["Workers PHP"]
      P --> DB[("MySQL")]
      P --> F["Archivos locales"]
      N -. "archivos autorizados, offload" .-> F
    end
```

```mermaid
flowchart LR
    subgraph LAN["LAN/WLAN escolar — límites y aceptación por verificar"]
      B["Navegador"] -->|HTTPS| IIS["IIS"]
      IIS -->|FastCGI| P["PHP: public/index.php"]
      P --> DB[("MySQL")]
      P --> F["Archivos locales"]
    end
```

Son alternativas, no servicios que deban desplegarse simultáneamente. El [contexto](system-context.md) cubre el recorrido principal de aula. La [guía del subdominio docente](../operaciones/subdominio-docente.md) describe el acceso externo opcional por separado; no es una dependencia de Internet para estudiantes en clase.

## Preguntas abiertas

- TBD (responsable: operación escolar): ¿qué variante es la base escolar soportada y dónde se registra su aceptación de LAN/WLAN, tabletas y HTTPS?
- TBD (responsable: operación escolar): ¿quién es dueño de las guías operativas y de sus fechas de verificación?
