---
title: ADR 0003 — Auditoría y transacción
owner: TBD
sources:
  - AGENTS.md
  - backend/tests/Feature/Academic/AcademicWriteTransactionTest.php
verified: 2292392
status: current
---

# ADR 0003 — Auditoría y transacción

**Estado de la decisión: propuesta.** Este registro resume evidencia existente y no constituye una aprobación nueva.

## Contexto

Se debe conservar evidencia e historia sin registrar parcialmente una mutación.

## Decisión

Reutilizar la transacción y el registro académico existentes. La [prueba de transacción](../../backend/tests/Feature/Academic/AcademicWriteTransactionTest.php) incluye rollback de estado, ordinal y evento.

## Consecuencias

Un resultado de commit incierto no permite repetir automáticamente; esa prueba no equivale a una auditoría completa de producción.
