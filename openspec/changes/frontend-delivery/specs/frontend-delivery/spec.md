# Frontend for Delivery

## ADDED Requirements

### Requirement: Accessibility gate
CI SHALL run axe on the sign-in screen and on the main screens of each role, and SHALL fail when any of them has a violation with impact `serious` or `critical` under the WCAG 2.1 A and AA rules.

#### Scenario: A screen loses an accessible name
- WHEN a change removes the label of a form field on a checked screen
- THEN the accessibility check fails and names the screen, the rule and the element.

#### Scenario: Clean screens
- WHEN no checked screen has a serious or critical violation
- THEN the accessibility check passes.

### Requirement: Sign-in methods by channel
The session response SHALL report the channel of the request as `school` or `external`. On the external teacher host, the sign-in screen SHALL offer only the password method; on the school network it SHALL keep offering password, QR card and ID plus PIN.

#### Scenario: Teacher subdomain
- WHEN someone opens the sign-in screen through the teacher subdomain
- THEN only the password form is shown, and no QR or PIN option appears.

#### Scenario: School network
- WHEN someone opens the sign-in screen on the school network
- THEN password, QR card and ID plus PIN are offered as before.

### Requirement: Privacy notice
EVAL SHALL show a privacy notice, reachable without signing in from the sign-in screen and, once signed in, from the account menu, and available without Internet. Until the school approves the text, the notice SHALL say that it is a draft pending approval.

#### Scenario: Before approval
- WHEN anyone opens the privacy notice before the approval is recorded
- THEN the notice states that it is a draft pending the school's approval.

### Requirement: Guided test with real users
The repository SHALL hold a script for a guided session with 5 students and 3 teachers and a results template that stores no personal data. The session SHALL run on a disposable or training database, never on the institutional one.

#### Scenario: Results recorded
- WHEN the school team returns the results of the session
- THEN they are recorded by anonymous code, with no names or ID numbers.
