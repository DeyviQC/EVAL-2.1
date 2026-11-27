# Teacher Subdomain Security

## ADDED Requirements

### Requirement: Login limits scoped to the account and the device
EVAL SHALL count failed password logins per normalized login name and per client device, and SHALL NOT count successful logins. A full account bucket SHALL refuse only that account. A full device bucket SHALL refuse only that device. A successful login SHALL clear its account bucket.

#### Scenario: A student mistypes on a shared network
- WHEN student A fails the password login six times within the account window from a device
- AND student B logs in with a correct password from another device, or from the same address, within that window
- THEN student B is authenticated
- AND student A receives 429 `too_many_attempts` until the account window ends.

#### Scenario: Password spraying from one device
- WHEN one device fails logins for many different accounts beyond the device limit
- THEN further logins from that device are refused with 429 until the device window ends
- AND logins from other devices are unaffected.

### Requirement: Real client address behind the local proxy
EVAL SHALL take the client address from the TCP peer: from `REMOTE_ADDR` under IIS, and from the proxy-owned `x-eval-client-ip` header behind the Node proxy, trusted only together with a valid proxy key. Client-supplied forwarding headers SHALL NOT set the client address on LAN hosts.

#### Scenario: Forged address header
- WHEN a client on the LAN sends `X-Forwarded-For`, `X-Eval-Client-Ip` or a similar header
- THEN the request is refused as today, and the limits use the real peer address.

### Requirement: Per-device student quick-login limits
EVAL SHALL limit QR and PIN login failures per device. The school-wide PIN failure bucket SHALL be removed, and the per-student PIN lock SHALL remain.

#### Scenario: One tablet guessing PINs
- WHEN one device exceeds the PIN failure limit
- THEN PIN login from that device is refused with 429
- AND PIN login from other devices keeps working.

### Requirement: Wait time on refusal
Every 429 `too_many_attempts` SHALL include `Retry-After` with the seconds until the bucket window ends, and the login screen SHALL show that wait.

#### Scenario: Locked account
- WHEN an account is refused for too many attempts
- THEN the response carries `Retry-After`
- AND the login form shows how many seconds to wait.

### Requirement: Cloudflare Access on the external teacher host
EVAL SHALL answer a request for a host listed in `EVAL_EXTERNAL_HOSTS` only when it carries a valid Cloudflare Access token: RS256, signed by a key of the configured team, `aud` matching `EVAL_ACCESS_AUD`, `iss` matching the team domain, and not expired. Otherwise it SHALL answer 403 `access_required` before routing. Missing Access configuration SHALL refuse every external request.

#### Scenario: Direct request to the tunnel without Access
- WHEN a request for the external host has no token, an expired token, a token for another application, or a forged signature
- THEN EVAL answers 403 `access_required`
- AND no session, login attempt or route handler runs.

### Requirement: Only teacher routes on the external host
On the external host, EVAL SHALL answer only the anonymous session and login routes and the approved teacher allowlist. Login and sessions there SHALL be accepted only for accounts whose single role is teacher, because role-dependent commands re-read role grants; every other path SHALL answer 404. LAN hosts SHALL keep their current routes.

#### Scenario: A director account from the Internet
- WHEN a director, vice principal, student, or teacher-and-vice-principal account logs in on the external host with a correct password
- THEN EVAL answers 401 `invalid_credentials`, the same as a wrong password.

#### Scenario: A teacher from the Internet
- WHEN a teacher with a valid Access token logs in on the external host
- THEN the teacher can use the courses, materials, activities, deliveries, assessments, notifications, supervision replies and classroom reports of their own assignments
- AND `/users`, catalog, enrollments, assignments, audit, director, vice-principal, student-access and student QR/PIN routes answer 404.
