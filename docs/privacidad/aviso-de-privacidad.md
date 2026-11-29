# Aviso de privacidad de EVAL

> **Borrador pendiente de aprobación del colegio.** Este texto describe lo que EVAL guarda hoy, según su código. No es una opinión legal: la dirección del colegio debe revisarlo bajo la Ley N.° 29733, Ley de Protección de Datos Personales, y su reglamento, y completar los espacios marcados con [COMPLETAR].

La pantalla «Privacidad» de EVAL muestra este mismo texto (`frontend/src/features/privacy/privacyNotice.ts`). Si cambia uno, cambie el otro: una prueba verifica que coincidan.

## Quién es responsable

La I.E. Nuestra Señora de las Mercedes es responsable de los datos que se registran en EVAL. Contacto para consultas o pedidos sobre estos datos: [COMPLETAR: nombre o cargo, y medio de contacto].

## Para qué se usan los datos

Solo para el trabajo escolar: organizar cursos y secciones, publicar materiales y actividades, recibir entregas, registrar calificaciones y comentarios, y permitir que la dirección y la subdirección acompañen ese trabajo. EVAL no vende datos, no muestra publicidad y no reemplaza a SIAGIE.

## Qué datos guarda EVAL

- **Cuenta:** nombre, usuario (en estudiantes, el DNI), contraseña cifrada de forma irreversible y rol (estudiante, docente, subdirección o dirección).
- **Organización escolar:** grado, sección y periodo de cada estudiante; cursos, grados y secciones a cargo de cada docente.
- **Trabajo escolar:** actividades y materiales que publican los docentes; respuestas y archivos que entregan los estudiantes, con sus versiones; calificaciones y comentarios de los docentes.
- **Acompañamiento:** observaciones entre la subdirección y los docentes sobre materiales, y avisos dentro de EVAL.
- **Acceso de estudiantes:** tarjetas QR y PIN de ingreso. EVAL guarda solo una huella cifrada de cada código, no el código.
- **Seguridad:** registros de quién creó, cambió o desactivó una cuenta y de los cambios académicos importantes; registros de las sesiones iniciadas; y contadores de intentos fallidos de ingreso, que guardan la dirección del dispositivo solo como huella cifrada.
- **Registros técnicos:** qué página se pidió, si funcionó y cuánto tardó. No incluyen nombres, contraseñas ni contenido de las entregas.

## Quién puede ver qué

- **Estudiantes:** solo su grado y sección, sus propias entregas y sus calificaciones.
- **Docentes:** solo los cursos, grados y secciones que tienen asignados, y las entregas de esos estudiantes.
- **Subdirección y dirección:** la información que necesitan para organizar y acompañar el trabajo escolar, según sus permisos en EVAL.

Estos límites se aplican en el servidor, no solo en la pantalla.

## Dónde se guardan

En el servidor del colegio, no en servicios de terceros. Los estudiantes usan EVAL por la red del colegio. Cuando un docente usa EVAL desde fuera del colegio, la conexión pasa cifrada por Cloudflare, que verifica su identidad antes de dejarlo llegar a EVAL; Cloudflare no guarda las entregas ni las calificaciones.

## Cuánto tiempo

- Las cuentas no se borran: se desactivan, para conservar la historia académica de cada estudiante. [COMPLETAR: plazo de conservación que defina el colegio].
- Las copias de seguridad diarias se conservan 7 días y las semanales, 4 semanas.
- Una sesión sin actividad se cierra sola después de 30 minutos.

## Derechos

Estudiantes, familias y personal pueden pedir acceso a sus datos, su corrección o, cuando corresponda, su cancelación u oposición, escribiendo a [COMPLETAR: contacto]. En el caso de estudiantes menores de edad, el pedido lo pueden hacer sus padres o apoderados.
