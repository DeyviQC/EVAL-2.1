---
title: Desarrollo guiado por especificaciones
owner: TBD
sources:
  - openspec/changes/academic-foundation/tasks.md
  - docs/pruebas/historico/academic-foundation-gate-1.1-approval.md
  - docs/pruebas/historico/u1-exception-record.md
  - openspec/changes/student-password-policy/proposal.md
  - openspec/changes/student-password-policy/verification.md
  - backend/app/Application/Accounts/LocalAccountService.php
  - backend/dev-runtime/verify-users-server.php
verified: 2292392
status: current
---

# 6. Desarrollo guiado por especificaciones

OpenSpec conserva propuestas, diseño, especificaciones y tareas; un archivo o commit por sí solo no demuestra autorización.

## Ciclo de un cambio

```mermaid
flowchart LR
    N[Necesidad] --> P[Propuesta y alcance]
    P --> S[Especificaciones y diseño]
    S --> R[Revisión y aprobación aplicable]
    R --> T[Tareas y prerrequisitos]
    T --> I[Implementación autorizada]
    I --> V[Pruebas y evidencia]
    V --> H[Revisión humana y cierre acotado]
    H -->|cambio posterior| N
```

Es una guía de lectura, no una máquina de estados obligatoria: algunos cambios pequeños documentan propuesta y verificación sin todos los artefactos. El [plan de academic-foundation](../../openspec/changes/academic-foundation/tasks.md) distingue requisitos aprobados, dependencias y puertas pendientes.

## Ejemplo real: contraseña estudiantil

1. [Propuesta](../../openspec/changes/student-password-policy/proposal.md): dejar de obligar el cambio a estudiantes; conservar autenticación y la política docente. Señala el riesgo de conservar una contraseña provisional conocida.
2. [Servicio](../../backend/app/Application/Accounts/LocalAccountService.php): `own()` reconoce únicamente el rol exclusivo de estudiante para la excepción de cambio obligatorio.
3. Git: `1365276 feat(accounts): stop forcing password changes for student accounts` incorpora propuesta, servicio, verificador y documentación; identificador comprobado en el historial local, ancestro de la base.
4. [Verificador](../../backend/dev-runtime/verify-users-server.php): comprueba creación y reinicio para estudiante, y comportamiento docente. El [registro histórico](../../openspec/changes/student-password-policy/verification.md) describe RED/GREEN y otras comprobaciones de entonces; **no son resultados nuevos**.

## Autorizaciones y excepciones: no son equivalentes

| Evidencia | Lo que efectivamente autoriza o acepta | Límite |
| --- | --- | --- |
| [Puerta 1.1](../../docs/pruebas/historico/academic-foundation-gate-1.1-approval.md) | Requisitos existentes, arquitectura base y prototipo sintético de cuatro roles, con revisión humana fechada. | No certifica accesibilidad manual ni cierra 1.2–1.8 o autoriza todo el trabajo futuro. |
| [Excepción U1](../../docs/pruebas/historico/u1-exception-record.md) | Prerrequisitos aislados y tareas 2.1–2.3; el apartado posterior registra verificación U1. | No era aprobación integral ni permiso para U2/U3; el registro posterior no amplía esas puertas. |
| [U10](../../docs/pruebas/historico/u10-human-approval.md) | Contrato mínimo de referencia inmutable de actividad. | No autoriza contenido ni procesamiento de entregas. |
| [U11](../../docs/pruebas/historico/u11-human-approval.md) | Referencia mínima de aceptación, ruta original y pruebas de carrera. | No incluye calificación, versiones ni política de repetición. |
| U12: [contrato](../../docs/pruebas/historico/u12-contract-human-approval.md), [runtime](../../docs/pruebas/historico/u12-runtime-human-approval.md), [UI](../../docs/pruebas/historico/u12-ui-human-approval.md), [navegación](../../docs/pruebas/historico/u12-navigation-human-approval.md) y [navegador](../../docs/pruebas/historico/u12-browser-human-approval.md) | Aprobaciones separadas para porciones y herramientas concretas, incluida una extensión de destino para Chromium. | Ninguna equivale a aceptación institucional, operación LAN, cierre global o autorización remota. |

Los registros son fechados y de alcance específico; consultar evidencias posteriores antes de interpretar estados históricos. Las decisiones sintetizadas para exposición están en [decisiones](../adr/decisiones.md).
