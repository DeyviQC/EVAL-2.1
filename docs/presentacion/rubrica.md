---
title: EVAL — guía de sustentación
owner: TBD
sources:
  - AGENTS.md
  - backend/database/migrations/**
  - backend/app/Http/**
  - openspec/changes/**
  - backend/routes/academic.php
  - frontend/src/features/academic-foundation/**
verified: 2292392
status: current
---

# EVAL: del problema a la evidencia

**Pregunta para abrir la presentación:** si se corta Internet a mitad de clase, ¿cómo puede un docente entregar material, recibir trabajos y conservar la evidencia? EVAL se diseñó para operar en la red local. Eso exige que el servidor, la red y la energía sigan disponibles; no significa que cada tablet pueda trabajar desconectada del servidor. Véanse las [reglas del proyecto](../../AGENTS.md).

## Recorrido por la rúbrica

| Criterio | Qué mostrar | Qué debería poder comprobar el jurado |
| --- | --- | --- |
| Identificación del problema y requerimientos | [Actores, alcance y matriz de trazabilidad](requisitos.md) | Qué necesita cada rol, qué se excluye y cómo se acepta un requisito. |
| Análisis y diseño del sistema | [Dominio](dominio.md), [estados](estados.md) y [base de datos](../datos/README.md) | Por qué matrícula y asignación son relaciones distintas y cómo se protege su historia. |
| Arquitectura de bajo y alto nivel | [Sistema y contenedores](../arquitectura/system-context.md), [despliegue](../arquitectura/deployment-variants.md) y [componentes](../arquitectura/components-and-flows.md) | Dónde se procesa una solicitud, dónde se autoriza y qué se guarda. |
| Desarrollo basado en SDD | [Caso documentado en OpenSpec](sdd.md) | Cómo se pasa de una especificación al código y a una prueba. |
| Pruebas unitarias e integración | [Estrategia y ejemplos](pruebas.md) y [ejecución](evidencia.md) | Qué regla se aísla y qué comprueba el diálogo entre componentes. |
| Pruebas End to End | [Resultados y límites](evidencia.md) | Qué se verificó realmente desde un navegador y qué falta validar en el colegio. |
| Interfaz y experiencia de usuario | [Navegación por rol y accesibilidad](experiencia.md) | Cómo cambia la tarea en pantalla según el usuario y el dispositivo. |
| Escalabilidad del frontend y backend | [Cliente, servidor y mediciones](escalabilidad.md) | Qué se midió, con qué carga y qué impide extrapolar a otro servidor. |
| Escalabilidad de base de datos | [Índices, contención y crecimiento](escalabilidad-bd.md) | Qué consulta aprovecha una clave, qué operaciones compiten y qué parte de la latencia no pertenece a MySQL. |

## Hilo conductor para la demostración

1. **Antes del curso:** distinguir una matrícula de una asignación docente. Usar el [glosario](../glossary.md) y el [modelo de datos](../arquitectura/data-and-contracts.md).
2. **Durante la clase:** recorrer la publicación de una actividad, la entrega y la evaluación. Comparar las pantallas con las secuencias de servidor. Usar solo datos ficticios; si no hay un entorno aislado verificado, explicar el flujo con los diagramas.
3. **Cuando algo falla:** mostrar un rechazo por rol y diferenciarlo de una escritura cuyo resultado se desconoce. Usar la [matriz de permisos](seguridad.md) y el [procedimiento de operación](operacion.md).
4. **Al cerrar:** separar capacidades implementadas, mediciones de laboratorio y aceptación pendiente. Una prueba local no demuestra la cobertura WLAN del colegio.

[Índice general de documentación](../README.md)
