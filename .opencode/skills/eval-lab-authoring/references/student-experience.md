# Student experience standard for EVAL simulators

A simulator passes only when a first-year student, alone with a tablet, can make something happen on the first tap and wants to try again. Correct physics with a dead first screen is a failed lab.

Study `../assets/exemplar-laboratorio-membrana.html` before building. Copy its structure, not its topic.

## 0. Target device

The school tablet is the target. Design for it first; larger screens must still work.

| Orientation | Viewport (CSS px) | Screen (CSS px) | DPR |
| --- | --- | --- | --- |
| Landscape | 808×387 | 809×506 | 2.38 |
| Portrait | 505×690 | 506×809 | 2.38 |

387 px of height is the tightest constraint. A layout built for 768×1024 or 1280×720 makes the student scroll between the stage and the choices, which breaks rule 1.

**Compact working area.** The stage and the active mission card form one working area that fits the viewport. Guides, the all-missions grid, and notes go below it.

- Header: one row, at most 56 px tall, with the title, the star total, «Borrar progreso», and the theme button. Below 600 px of height or width, hide the course eyebrow or put it in the same row.
- Landscape (`@media (orientation: landscape) and (max-height: 520px)`): two columns at `height: calc(100dvh - header)`. The stage is on the left. The active mission card is on the right, 300–360 px wide; its tabs sit at the top and its content scrolls inside the card. The canvas fits the stage height and keeps its aspect ratio. Stage readouts (counters, charts, monitors) go inside the stage or into the card, never below the stage.
- Portrait (`@media (orientation: portrait) and (max-width: 600px)`): the stage is `position: sticky; top: 0`, at most 42 % of the viewport height, so it stays visible while the card below it scrolls. Lay out 2–3 prediction choices so that the question, the choices, and the primary button fit under the stage; use two columns or short labels if needed.
- Canvas text is at least 11 CSS px at the target size. Size it from the canvas's CSS size, not from a fixed internal width.

## 1. First tap works

- The page opens in a working state: objects already visible on the stage, ideally already moving or one tap from moving.
- Never show a disabled primary button that has no explanation next to it. If an action is gated (for example, prediction first), put the gate **inside the same card as the action button**, visible in the same viewport as the stage on the target tablet (section 0). Better: the primary button itself opens the prediction step.
- The student must see the stage at the moment they choose and while objects move. Never scroll the stage out of view to reveal choices. In landscape, place the prediction choices beside the stage or overlay them on it, not below it.
- Prefer one-tap prediction choices (A / B / tie, or 2–3 options) over a required free-text field. Ask "why?" in an optional text field, or after the result.
- Every tap gives visible feedback within 100 ms: motion, a counter, a ring, a toast.

## 2. Motion people can see

- At the default playback, the main event lasts **4–8 s of real time in every scenario**, from the fastest to the slowest. Compute the playback factor per trial from the slowest arrival: `factor = clamp(6 / simulatedDuration, …)`. A single fixed factor fails: ×0.125 turns a 1 m bowling-ball fall into 3.6 s but a 10 m feather fall into 95 s.
- When the motion represents physical time, show the factor on screen ("cámara lenta ×0,05", or "acelerado ×2" for slow events) while the clocks keep showing simulated time. A manual speed selector may override the default.
- When the motion is only illustrative (the model computes an end state, such as flotation equilibrium), do not show a speed factor: it means nothing to a student. Say once, in plain words, that the motion is a drawing and the end position is the result.
- Make the motion feel physical even when it is illustrative: bobbing before settling, a splash on entry, a slower sink in a denser liquid.
- Before reporting, list every preset and every extreme of the custom controls with its real-time duration.
- Moving objects are at least **30 CSS px** on the target tablet (section 0). The stage uses its space for the subject, not empty grid.
- Animate with `requestAnimationFrame` and a fixed simulation step; never `setInterval`. Stop drawing while paused.

## 3. Game layer

- 3–4 missions in a deliberate order, each: **predict → experiment → compare**. The explanation stays hidden until the mission's goal is met.
- Each mission has a live, measurable goal ("Meta: 12 / 16 dentro") and a "Preparar experimento" button that sets the scenario in one tap.
- Stars: one for completing, one for a matching prediction, one for a follow-up question that targets a classic misconception. Show the total in the header. Never punish a wrong prediction; say "the model showed something different — that's how you learn."
- Celebrate completion (confetti or similar on canvas, a short toast). Respect `prefers-reduced-motion`.
- Add one delightful detail that belongs to the subject: molecules with eyes that look where they move, a stroboscopic trail for falling bodies, a "−1 ATP" pop at a pump. Never decorate with emoji.
- Optional progress in `localStorage`, every access wrapped in `try/catch`. The page must work when storage is blocked.

## 4. Visual design

- Light and dark themes from CSS tokens on `:root`, with dark overrides under `prefers-color-scheme` and `[data-theme]`. The body sets an explicit background.
- A palette taken from the subject (cell: water blue, cytoplasm cream, lipid amber). Not a generic navy dashboard, not purple gradients.
- Offline: system font stacks only, no web fonts, no CDN, everything inline in one HTML file.
- Layout: stage first, in the compact working area of section 0. Missions in cards that wrap. No horizontal page scroll at 375 px.
- Touch targets at least 44 px. Visible focus. Spanish UI copy in plain student language ("Toca un lado de la membrana para soltar moléculas").

## 5. Science honesty (keeps the existing hard rules)

- State simplifications inside the page, next to the control they affect ("Bomba (modelo simplificado)" plus a one-line note on the real mechanism).
- Do not exaggerate an effect to make it visible. If the model shows a small effect, make that the lesson: repeat trials from the same start and compare averages.
- Show both directions of a flow when that matters (entered / left counters), not only the net total.

## 6. Pedagogical review

Answer each question in the report, mission by mission. A "no" blocks delivery until fixed.

| Question | Failure seen in a real prototype |
| --- | --- |
| Does the picture show the quantity the lesson depends on? Draw relative sizes honestly (an exaggerated but ordered scale is fine; a uniform icon is not). | A 30 L log and a 0.002 L nail drawn the same size, inside identical badges, in a lesson about volume. |
| Before the prediction, is anything visible that gives the answer away? Show only what the misconception relies on (for example, mass); reveal the deciding data (volume, density) after the result. | Density shown next to the liquid's density before predicting; a switch label saying "a favor del gradiente, sin ATP" before the mission asked about it. |
| Does every control used by a mission change at least one outcome in that mission? Compute every object × condition combination and list it. | Salt water changed no outcome with the available objects, yet a mission was about changing the liquid. |
| Does any mission hinge on a value within about 5 % of its threshold, where real materials vary? Avoid it, or present it as "depends on the exact material". | Ice (0.917 kg/L) in oil (0.90 kg/L) shown as a certain "sinks"; real cooking oil is 0.91–0.93 kg/L. |
| Is the comparison simultaneous when the question is "which one…?" One tap after the prediction starts both. | Tapping sample A released only A; B needed a second tap. |
| Does each mission's explanation answer that mission's question, in student words? | The same generic paragraph after every mission. |
| Would a 12-year-old understand every label without help? Remove jargon and units the lesson does not teach. | "Animación ×0,387 · no es tiempo físico". |

Prefer the classic, unambiguous example the curriculum already uses (for flotation: an egg that sinks in fresh water and floats in salt water).

## 7. Verify as a student before reporting

Run this in a real browser and report each item as passed, failed or not tested:

| Check | How |
| --- | --- |
| First tap | Fresh load. Tap the first thing a student would tap. Something must move or respond. |
| Full mission | Complete mission 1 end to end without editing the DOM or calling functions directly. Report the stars earned. |
| Event duration | Real seconds at the default speed for every preset and for the extremes of the custom controls. All must fall within 4–8 s. |
| Tablet landscape | 808×387 at DPR 2.38, in each mission: check with `getBoundingClientRect` that the stage, the prediction choices, and the primary button are fully inside the viewport (scrolling only inside the card). Take a screenshot mid-event. |
| Tablet portrait | 505×690 at DPR 2.38, in each mission: the whole stage stays visible, and the choices and the primary button are reachable without scrolling the stage away. Take a screenshot. |
| Larger screens and phone | 1280×720, 768×1024, and 375×812: no horizontal scroll and nothing clipped. Take screenshots. |
| Console | Zero errors during the whole run. |
| Load | Fill to the particle or object cap and confirm it still responds to touch. Physical-tablet results are reported separately from emulation. |

Do not report "it works" from reading the code. If a browser is unavailable, say so and list every check as not tested.
