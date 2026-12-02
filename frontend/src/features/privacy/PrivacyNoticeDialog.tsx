import { AcademicDialog } from '../academic-foundation/AcademicDialog.js';
import { PRIVACY_DRAFT_BANNER, PRIVACY_NOTICE_APPROVED, privacyNotice } from './privacyNotice.js';

/** The privacy notice text, with the draft banner until the school approves it. */
export function PrivacyNoticeContent() {
  return (
    <article className="eval-privacy-notice space-y-4 text-sm leading-relaxed text-text">
      <h2 className="text-lg font-semibold">{privacyNotice.title}</h2>
      {!PRIVACY_NOTICE_APPROVED && (
        <p role="note" className="rounded-lg border border-border bg-surface-2 px-3 py-2 font-semibold">
          {PRIVACY_DRAFT_BANNER}
        </p>
      )}
      {privacyNotice.sections.map((section) => (
        <section key={section.heading} className="space-y-2">
          <h3 className="font-semibold">{section.heading}</h3>
          {section.paragraphs.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          {section.items.length > 0 && (
            <ul className="list-disc space-y-1 pl-5">
              {section.items.map((item) => (
                <li key={item.text}>
                  {item.label && <strong>{item.label}: </strong>}
                  {item.text}
                </li>
              ))}
            </ul>
          )}
          {section.after?.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </section>
      ))}
    </article>
  );
}

export function PrivacyNoticeDialog({ onClose }: { onClose: () => void }) {
  return (
    <AcademicDialog label="Aviso de privacidad" closeLabel="Cerrar aviso de privacidad" onClose={onClose}>
      <PrivacyNoticeContent />
    </AcademicDialog>
  );
}
