---
name: eval-lab-authoring
description: "Trigger: Laboratorios EVAL, inquiry activity, educational simulation, simulator prototype. Design engaging, tablet-ready local labs and verify them as a student."
license: "UNLICENSED"
metadata:
  author: "EVAL"
  version: "1.2"
---

## Activation Contract

Load when planning, authoring, or reviewing an EVAL lab. Planning and review do not authorize implementation.

## Hard Rules

- Choose the publication route first (see Decision Gates). Optional labs in the Laboratorios section need no teacher validation: teachers choose whether to use them. Labs assigned through Tasks still require explicit approval of the named lab and applicable OpenSpec requirements, design, and prototype before implementation.
- Every lab, optional or assigned, passes the pedagogical review and an independent review by a different agent or person, who opens it in a browser before publication. The author never reviews their own lab alone.
- Label measured evidence, model outputs, and synthetic test data separately. Use AI during authoring only; never present generated values or footage as observations.
- Keep approved resources local: no CDN, external runtime calls, telemetry, or arbitrary HTML uploads. Isolate approved executable resources from the EVAL session.
- Keep provenance, edition, and redistribution rights with the Library resource. Reuse Tasks for the original prediction, final submission, and teacher feedback; enforce assignment scope server-side.
- Before building or reviewing a simulator, read [the student experience standard](references/student-experience.md) and study [the exemplar](assets/exemplar-laboratorio-membrana.html). Meet every rule there; scientific correctness alone does not pass.
- The first tap must produce visible motion or feedback. Never ship a disabled primary action whose gate (such as the prediction) sits outside the same card and viewport at 768×1024.
- Every scenario's main event lasts 4–8 s of real time at the default speed, including the slowest one. Derive the slow-motion factor per trial, never one fixed factor. Show it on screen only when the motion represents physical time. Moving objects measure at least 44 CSS px on tablet.
- The stage stays visible while the student predicts and while objects move, in tablet portrait (768×1024) and landscape (1280×720). In landscape, put the prediction beside the stage, not below it.
- Run the pedagogical review in the standard before reporting: the picture must not contradict the lesson (honest relative size), nothing visible may reveal the answer before the prediction, and no mission may hinge on a borderline value.
- Never report a simulator as working from code alone. Complete one mission in a real browser as a student would, by tapping, not by calling functions.

## Decision Gates

| Publication route | Requirements |
| --- | --- |
| Optional lab in the Laboratorios section | Pedagogical review, independent browser review, and student verification. No teacher validation, no grading, no stored student work. |
| Lab assigned through Tasks (prediction kept, submitted, reviewed) | Everything above, plus OpenSpec approval and the Tasks flow in step 4. |

| Learning need | Resource |
| --- | --- |
| Measure a real event | Physical trial or numbered frames from original footage, with equivalent textual evidence. |
| Change an otherwise inaccessible variable | Small local model with independently testable rules; add a library only for a demonstrated need. |
| Event too fast or too small to see | Default slow motion with an on-screen scale, larger objects, or a trace (stroboscopic marks); never alter the physics. |
| Model effect is small or noisy | Make repetition the lesson: same start, several trials, compare averages. |

## Execution Steps

1. Cite the grade-level source and leave timing unassigned. Specify prediction, variable, controls, observable evidence, and what the evidence cannot show.
2. For assigned labs, draft a one-column flow: save prediction before explanation, open the resource, return without losing work, and submit evidence and conclusion. Optional labs keep their missions inside the simulator.
3. For recordings, preserve original timestamps and report resolution. For models, state assumptions and units; test expected cases separately from rendering. Provide native keyboard/touch controls and text alternatives.
   For simulators, build the game layer from the standard: 3–4 missions (predict → experiment → compare), one-tap scenario setup, live goals, stars, a celebration, and one subject-specific delightful detail. Use light and dark themes, system fonts, and a single offline HTML file.
   Then run the student verification table in the standard and attach screenshots at 768×1024, 1280×720, 1024×768, and 375×812, the landscape one taken mid-event.
4. After authorization, use the isolated test runtime and Playwright to follow the same activity and submission through feedback. Block external Internet without blocking LAN, start with cold cache, and check scope denials, orientation, save failures, and retry without duplicates.

## Output Contract

Report the publication route, resource choice, provenance, evidence limits, the independent review status, and checks as passed, failed, or not tested. For simulators, include the first-tap result, the shortest and longest event durations across all scenarios, the stars earned in the mission run, the pedagogical review answers per mission, and the screenshot paths. Report physical tablet checks separately from emulation.

## References

- [Student experience standard](references/student-experience.md)
- [Exemplar simulator](assets/exemplar-laboratorio-membrana.html)
- [Approval and spec rules](../../../openspec/config.yaml)
- [Local development and verification](../../../docs/local-development.md)
