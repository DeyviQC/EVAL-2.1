# Tasks: frontend for delivery

Gate: requirements, design, the development dependency and the open decisions in `design.md` must be approved before task 1.1.

## 1. Accessibility

- [ ] 1.1 Install `@axe-core/playwright`; add `accessibility.spec.ts` over the listed screens. Show RED on today's violations.
- [ ] 1.2 Fix each serious or critical violation at its component until the check is GREEN.
- [ ] 1.3 Run the check in the CI `smoke` job.

## 2. Sign-in by channel

- [ ] 2.1 Report `channel` in the session responses. RED/GREEN backend check per host.
- [ ] 2.2 Show only the password method when `channel` is `external`. RED/GREEN frontend test.

## 3. Privacy notice

- [ ] 3.1 Write `docs/privacidad/aviso-de-privacidad.md` from what EVAL stores, with blanks for retention and contact.
- [ ] 3.2 Privacy screen linked from sign-in and the account menu, bundled for offline use, with the draft banner.
- [ ] 3.3 After the user confirms the school's approval: final text and banner removed.

## 4. Real users

- [ ] 4.1 Session script, consent wording, questionnaire and results template.
- [ ] 4.2 Record the results the user brings back; turn in-scope findings into tasks.
