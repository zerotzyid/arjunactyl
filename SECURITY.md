# Security Policy — arjunactyl

## Supported Versions

Security updates are released for the latest stable version of arjunactyl.

| Version | Supported |
| --- | --- |
| Latest (`main` / latest release) | Yes |
| Older versions | No |

## Reporting a Vulnerability

Do **not** report security vulnerabilities through public GitHub issues or public chat channels.

### How to Report
- Use **GitHub Private Vulnerability Reporting** (Security Advisories) on the repository.
- Include vulnerability type, reproduction steps, proof-of-concept (if available), and potential impact.

### Scope Priorities
Because arjunactyl executes customer workloads in containers and processes billing/payments, critical priority is given to:
- Container escape or host node privilege escalation
- Payment webhook spoofing, replay, or amount manipulation
- Authentication bypass, session hijacking, or RBAC/subuser privilege escalation
- Leakage of API tokens, payment secrets, or WhatsApp session credentials

### Upstream Attribution
arjunactyl is forked from [Struxa](https://github.com/struxadotcloud/struxa) (MIT). Vulnerabilities originating in upstream Struxa will also be coordinated responsibly with upstream maintainers.
