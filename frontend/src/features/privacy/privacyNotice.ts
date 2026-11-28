// Privacy notice shown in EVAL. Source text: docs/privacidad/aviso-de-privacidad.md; a test keeps both equal.
// Bundled with the app so the notice opens without Internet.

/** Set to true only after the school approves the text; until then the notice says it is a draft. */
export const PRIVACY_NOTICE_APPROVED = false;

export const PRIVACY_DRAFT_BANNER = 'Borrador pendiente de aprobación del colegio.';

export type PrivacyItem = { label?: string; text: string };
export type PrivacySection = { heading: string; paragraphs: string[]; items: PrivacyItem[]; after?: string[] };

export const privacyNotice: { title: string; sections: PrivacySection[] } = {
  title: 'Aviso de privacidad de EVAL',
  sections: [
    {
      heading: 'Quién es responsable',
      paragraphs: [
        'La I.E. Nuestra Señora de las Mercedes es responsable de los datos que se registran en EVAL. Contacto para consultas o pedidos sobre estos datos: [COMPLETAR: nombre o cargo, y medio de contacto].',
      ],
      items: [],
    },
    {
      heading: 'Para qué se usan los datos',
      paragraphs: [
        'Solo para el trabajo escolar: organizar cursos y secciones, publicar materiales y actividades, recibir entregas, registrar calificaciones y comentarios, y permitir que la dirección y la subdirección acompañen ese trabajo. EVAL no vende datos, no muestra publicidad y no reemplaza a SIAGIE.',
      ],
      items: [],
    },
    {
      heading: 'Qué datos guarda EVAL',
      paragraphs: [],
      items: [
        {
          label: 'Cuenta',
          text: 'nombre, usuario (en estudiantes, el DNI), contraseña cifrada de forma irreversible y rol (estudiante, docente, subdirección o dirección).',
        },
        {
          label: 'Organización escolar',
          text: 'grado, sección y periodo de cada estudiante; cursos, grados y secciones a cargo de cada docente.',
        },
        {
          label: 'Trabajo escolar',
          text: 'actividades y materiales que publican los docentes; respuestas y archivos que entregan los estudiantes, con sus versiones; calificaciones y comentarios de los docentes.',
        },
        {
          label: 'Acompañamiento',
          text: 'observaciones entre la subdirección y los docentes sobre materiales, y avisos dentro de EVAL.',
        },
        {
          label: 'Acceso de estudiantes',
          text: 'tarjetas QR y PIN de ingreso. EVAL guarda solo una huella cifrada de cada código, no el código.',
        },
        {
          label: 'Seguridad',
          text: 'registros de quién creó, cambió o desactivó una cuenta y de los cambios académicos importantes; registros de las sesiones iniciadas; y contadores de intentos fallidos de ingreso, que guardan la dirección del dispositivo solo como huella cifrada.',
        },
        {
          label: 'Registros técnicos',
          text: 'qué página se pidió, si funcionó y cuánto tardó. No incluyen nombres, contraseñas ni contenido de las entregas.',
        },
      ],
    },
    {
      heading: 'Quién puede ver qué',
      paragraphs: [],
      items: [
        { label: 'Estudiantes', text: 'solo su grado y sección, sus propias entregas y sus calificaciones.' },
        {
          label: 'Docentes',
          text: 'solo los cursos, grados y secciones que tienen asignados, y las entregas de esos estudiantes.',
        },
        {
          label: 'Subdirección y dirección',
          text: 'la información que necesitan para organizar y acompañar el trabajo escolar, según sus permisos en EVAL.',
        },
      ],
      after: ['Estos límites se aplican en el servidor, no solo en la pantalla.'],
    },
    {
      heading: 'Dónde se guardan',
      paragraphs: [
        'En el servidor del colegio, no en servicios de terceros. Los estudiantes usan EVAL por la red del colegio. Cuando un docente usa EVAL desde fuera del colegio, la conexión pasa cifrada por Cloudflare, que verifica su identidad antes de dejarlo llegar a EVAL; Cloudflare no guarda las entregas ni las calificaciones.',
      ],
      items: [],
    },
    {
      heading: 'Cuánto tiempo',
      paragraphs: [],
      items: [
        {
          text: 'Las cuentas no se borran: se desactivan, para conservar la historia académica de cada estudiante. [COMPLETAR: plazo de conservación que defina el colegio].',
        },
        { text: 'Las copias de seguridad diarias se conservan 7 días y las semanales, 4 semanas.' },
        { text: 'Una sesión sin actividad se cierra sola después de 30 minutos.' },
      ],
    },
    {
      heading: 'Derechos',
      paragraphs: [
        'Estudiantes, familias y personal pueden pedir acceso a sus datos, su corrección o, cuando corresponda, su cancelación u oposición, escribiendo a [COMPLETAR: contacto]. En el caso de estudiantes menores de edad, el pedido lo pueden hacer sus padres o apoderados.',
      ],
      items: [],
    },
  ],
};
