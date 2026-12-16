---
title: ADR 0002 — Autorización en servidor
owner: TBD
sources:
  - AGENTS.md
  - backend/routes/academic.php
  - openspec/changes/student-password-policy/proposal.md
verified: 2292392
status: current
---

# ADR 0002 — Autorización en servidor

**Estado de la decisión: propuesta.** Este registro resume evidencia existente y no constituye una aprobación nueva.

## Contexto

Una interfaz filtrada no es una frontera de seguridad.

## Decisión

El servidor recibe el actor y aplica políticas al recurso; los menús no conceden permisos. [Componentes](../arquitectura/components-and-flows.md) y [reglas](../../AGENTS.md).

## Consecuencias

Probar acceso permitido y denegado, especialmente fuera de asignación. La [excepción de contraseña estudiantil](../../openspec/changes/student-password-policy/proposal.md) no elimina autenticación.
