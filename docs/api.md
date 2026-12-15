# API reference

Base path: `/api/v1`. All responses are JSON envelopes:

- Success: `{ "data": ..., "meta": { "requestId": "..." } }`
- Error: `{ "error": { "code": "...", "message": "...", "requestId": "...", "details": [...] } }`

Authentication uses the `reel_session` HttpOnly cookie issued by
`POST /auth/login`. State-changing requests also require the `X-CSRF-Token`
header. `Authorization: Bearer <token>` is supported for automated clients.

Every protected request is scoped by the `X-Organisation-Id` header (or the
`organisationId` query parameter). Membership and permissions are resolved
server-side; a client cannot widen its scope by changing headers.

Generated from the router: **533 routes** across 34 modules.

## Access

| Method | Path | Access |
| --- | --- | --- |
| GET | `/access/delegations` | delegations.manage.daycare |
| POST | `/access/delegations` | delegations.manage.daycare |
| POST | `/access/delegations/:id/revoke` | delegations.manage.daycare |
| GET | `/access/effective/:userId` | access.read.daycare |
| POST | `/access/invitations` | access.manage.daycare |
| GET | `/access/memberships` | access.read.daycare |
| PATCH | `/access/memberships/:id` | access.manage.daycare |
| POST | `/access/memberships/:id/roles` | access.manage.daycare |
| DELETE | `/access/memberships/:id/roles/:roleId` | access.manage.daycare |
| POST | `/access/memberships/bulk` | access.manage.daycare |
| GET | `/access/permissions` | access.read.daycare |
| GET | `/access/roles` | access.read.daycare |

## Admissions

| Method | Path | Access |
| --- | --- | --- |
| GET | `/admissions/applications` | admissions.read.daycare |
| POST | `/admissions/applications` | admissions.manage.daycare |
| GET | `/admissions/applications/:id` | admissions.read.daycare |
| POST | `/admissions/applications/:id/enrol` | admissions.enrol.daycare |
| POST | `/admissions/applications/:id/fee-link` | admissions.manage.daycare |
| POST | `/admissions/applications/:id/review` | admissions.manage.daycare |
| POST | `/admissions/applications/bulk` | admissions.manage.daycare |
| GET | `/admissions/enquiries` | admissions.read.daycare |
| POST | `/admissions/enquiries` | admissions.manage.daycare |
| GET | `/admissions/enquiries/:id` | admissions.read.daycare |
| PATCH | `/admissions/enquiries/:id` | admissions.manage.daycare |
| POST | `/admissions/enquiries/:id/convert` | admissions.manage.daycare |
| POST | `/admissions/enquiries/bulk` | admissions.manage.daycare |
| GET | `/admissions/overview` | admissions.read.daycare |

## Ads

| Method | Path | Access |
| --- | --- | --- |
| POST | `/ads/:id/events` | organisation.read.daycare OR media.read.daycare OR curriculum.read.daycare OR attendance.read.assigned OR staff.read.daycare OR finance.read.daycare OR admissions.read.daycare OR learners.read.assigned OR parent.read.own OR platform.organisations.read |
| GET | `/ads/serve` | organisation.read.daycare OR media.read.daycare OR curriculum.read.daycare OR attendance.read.assigned OR staff.read.daycare OR finance.read.daycare OR admissions.read.daycare OR learners.read.assigned OR parent.read.own OR platform.organisations.read |

## Announcements

| Method | Path | Access |
| --- | --- | --- |
| GET | `/announcements` | announcements.read.daycare OR announcements.manage.daycare |
| POST | `/announcements` | announcements.manage.daycare |
| PATCH | `/announcements/:id` | announcements.manage.daycare |
| POST | `/announcements/:id/archive` | announcements.manage.daycare |
| POST | `/announcements/:id/calendar-event` | announcements.manage.daycare |
| POST | `/announcements/:id/publish` | announcements.manage.daycare |
| POST | `/announcements/bulk` | announcements.manage.daycare |

## Assessments

| Method | Path | Access |
| --- | --- | --- |
| POST | `/assessments/learner` | assessments.create.assigned OR assessments.publish.daycare |
| GET | `/assessments/learner/:learnerId` | assessments.read.daycare OR assessments.read.assigned |
| GET | `/assessments/monthly-arcs` | assessments.create.assigned OR assessments.read.assigned OR assessments.create.assigned OR organisation.settings.manage |
| PUT | `/assessments/monthly-arcs` | assessments.create.assigned OR assessments.create.assigned OR organisation.settings.manage |
| GET | `/assessments/observations` | assessments.read.daycare OR assessments.read.assigned |
| POST | `/assessments/observations` | assessments.create.assigned |
| PATCH | `/assessments/observations/:id` | assessments.create.assigned |
| POST | `/assessments/observations/:id/amend` | assessments.publish.daycare |
| GET | `/assessments/observations/:id/comments` | assessments.read.daycare OR assessments.create.assigned OR assessments.read.assigned |
| POST | `/assessments/observations/:id/comments` | assessments.publish.daycare OR assessments.create.assigned OR assessments.read.daycare |
| POST | `/assessments/observations/:id/publish` | assessments.publish.daycare |
| POST | `/assessments/observations/:id/submit` | assessments.create.assigned |
| POST | `/assessments/observations/bulk` | assessments.create.assigned OR assessments.publish.daycare |
| GET | `/assessments/overview` | assessments.read.daycare |
| GET | `/assessments/periods` | assessments.read.daycare |
| POST | `/assessments/periods` | assessments.publish.daycare |
| POST | `/assessments/quick-moments` | assessments.create.assigned OR assessments.create.assigned |
| POST | `/assessments/quick-moments/bulk` | assessments.create.assigned OR assessments.publish.daycare |
| POST | `/assessments/reports/generate` | assessments.read.daycare OR parent.read.own |

## Audit

| Method | Path | Access |
| --- | --- | --- |
| GET | `/audit` | audit.read.daycare |

## Auth

| Method | Path | Access |
| --- | --- | --- |
| POST | `/auth/change-password` | Authenticated |
| POST | `/auth/forgot-password` | Public |
| POST | `/auth/impersonation/stop` | Authenticated |
| POST | `/auth/invitations/accept` | Public |
| POST | `/auth/login` | Public |
| POST | `/auth/logout` | Authenticated |
| POST | `/auth/mfa/challenge` | Public |
| POST | `/auth/mfa/disable` | Authenticated |
| POST | `/auth/mfa/enable` | Authenticated |
| POST | `/auth/mfa/setup` | Authenticated |
| POST | `/auth/reset-password` | Public |
| GET | `/auth/session` | Authenticated |
| POST | `/auth/verify-email` | Authenticated |

## Authorised Collectors

| Method | Path | Access |
| --- | --- | --- |
| DELETE | `/authorised-collectors/:id` | collections.manage.daycare |
| PATCH | `/authorised-collectors/:id/approval` | collections.manage.daycare |
| PATCH | `/authorised-collectors/:id/trust` | collections.manage.daycare |

## Automation

| Method | Path | Access |
| --- | --- | --- |
| POST | `/automation/attendance-reminders` | organisation.settings.manage |
| POST | `/automation/data-exports` | Platform only · platform.organisations.manage |
| POST | `/automation/fraud-scan` | Platform only · platform.organisations.manage |
| POST | `/automation/parent-onboarding` | organisation.settings.manage |
| POST | `/automation/pickup-brief` | organisation.settings.manage |
| POST | `/automation/platform-backup` | Platform only · platform.organisations.manage |
| POST | `/automation/portfolio-digest` | organisation.settings.manage |
| POST | `/automation/sweep` | organisation.settings.manage |
| POST | `/automation/weekly-digest` | organisation.settings.manage |

## Automation Rules

| Method | Path | Access |
| --- | --- | --- |
| GET | `/automation-rules` | organisation.settings.manage |
| POST | `/automation-rules` | organisation.settings.manage |

## Billing

| Method | Path | Access |
| --- | --- | --- |
| PUT | `/billing/payment-account` | organisation.settings.manage |
| GET | `/billing/payouts` | organisation.settings.manage |
| POST | `/billing/setup/pay` | organisation.settings.manage |
| POST | `/billing/subscription/pay` | organisation.settings.manage |
| POST | `/billing/subscription/upgrade` | organisation.settings.manage |
| GET | `/billing/summary` | organisation.settings.manage |

## Books

| Method | Path | Access |
| --- | --- | --- |
| GET | `/books` | organisation.read.daycare OR platform.settings.manage |
| POST | `/books` | organisation.settings.manage OR platform.settings.manage |
| DELETE | `/books/:id` | organisation.settings.manage OR platform.settings.manage |
| PATCH | `/books/:id` | organisation.settings.manage OR platform.settings.manage |
| POST | `/books/import` | platform.settings.manage |

## Branches

| Method | Path | Access |
| --- | --- | --- |
| GET | `/branches` | branches.read.daycare |
| POST | `/branches` | branches.manage.daycare |
| PATCH | `/branches/:id` | branches.manage.daycare |

## Classrooms

| Method | Path | Access |
| --- | --- | --- |
| GET | `/classrooms` | classrooms.read.daycare |
| POST | `/classrooms` | classrooms.manage.daycare |
| PATCH | `/classrooms/:id` | classrooms.manage.daycare |

## Collections

| Method | Path | Access |
| --- | --- | --- |
| GET | `/collections/gate` | collections.record.daycare |
| GET | `/collections/requests/:id` | collections.record.daycare |

## Communications

| Method | Path | Access |
| --- | --- | --- |
| GET | `/communications/overview` | messages.read.own OR announcements.read.daycare |

## Consent

| Method | Path | Access |
| --- | --- | --- |
| GET | `/consent` | consent.read.daycare |
| POST | `/consent` | consent.manage.daycare |
| POST | `/consent/:id/withdraw` | consent.manage.daycare OR parent.forms.submit.own |

## Conversations

| Method | Path | Access |
| --- | --- | --- |
| GET | `/conversations` | messages.read.own OR announcements.manage.daycare |
| POST | `/conversations` | messages.send.own |
| GET | `/conversations/:id` | messages.read.own OR announcements.manage.daycare |
| POST | `/conversations/:id/close` | messages.send.own |
| POST | `/conversations/:id/messages` | messages.send.own |
| POST | `/conversations/:id/read` | messages.read.own |

## Corrections

| Method | Path | Access |
| --- | --- | --- |
| GET | `/corrections` | records.correct.daycare |
| POST | `/corrections` | records.correct.daycare |
| GET | `/corrections/:id` | records.correct.daycare |
| POST | `/corrections/:id/approve` | records.approve.daycare |
| POST | `/corrections/:id/reject` | records.approve.daycare |
| GET | `/corrections/resources` | records.correct.daycare |
| GET | `/corrections/resources/:type` | records.correct.daycare |
| GET | `/corrections/resources/:type/:id` | records.correct.daycare |

## Cron

| Method | Path | Access |
| --- | --- | --- |
| POST | `/cron/attendance-reminders` | Public |
| POST | `/cron/data-exports` | Public |
| GET | `/cron/fraud-scan` | Public |
| POST | `/cron/fraud-scan` | Public |
| POST | `/cron/parent-onboarding` | Public |
| POST | `/cron/pickup-brief` | Public |
| POST | `/cron/platform-backup` | Public |
| POST | `/cron/portfolio-digest` | Public |
| POST | `/cron/weekly-digest` | Public |

## Curriculum

| Method | Path | Access |
| --- | --- | --- |
| GET | `/curriculum/activities` | curriculum.read.daycare |
| POST | `/curriculum/activities` | curriculum.create.daycare |
| PATCH | `/curriculum/activities/:id` | curriculum.create.daycare |
| POST | `/curriculum/activities/:id/archive` | curriculum.create.daycare |
| POST | `/curriculum/adopt` | curriculum.create.daycare |
| GET | `/curriculum/calendar` | curriculum.read.daycare |
| POST | `/curriculum/calendar/events` | curriculum.create.daycare |
| DELETE | `/curriculum/calendar/events/:id` | curriculum.create.daycare |
| GET | `/curriculum/calendar/events/:id` | curriculum.read.daycare |
| PATCH | `/curriculum/calendar/events/:id` | curriculum.create.daycare |
| POST | `/curriculum/calendar/events/:id/cancel` | curriculum.create.daycare |
| POST | `/curriculum/calendar/events/:id/complete` | curriculum.create.daycare |
| POST | `/curriculum/calendar/events/:id/duplicate` | curriculum.create.daycare |
| GET | `/curriculum/calendar/events/:id/participation` | curriculum.read.daycare |
| POST | `/curriculum/calendar/events/:id/share` | curriculum.create.daycare OR assessments.create.assigned |
| POST | `/curriculum/calendar/events/:id/start` | curriculum.create.daycare |
| GET | `/curriculum/domains` | curriculum.read.assigned OR curriculum.read.daycare OR assessments.read.assigned OR assessments.create.assigned |
| POST | `/curriculum/domains` | curriculum.create.daycare |
| GET | `/curriculum/frameworks` | curriculum.read.daycare |
| POST | `/curriculum/frameworks` | curriculum.create.daycare |
| POST | `/curriculum/frameworks/from-template` | curriculum.create.daycare |
| GET | `/curriculum/guide-positions` | curriculum.read.daycare |
| GET | `/curriculum/lesson-plans` | curriculum.read.daycare |
| POST | `/curriculum/lesson-plans` | curriculum.create.daycare |
| GET | `/curriculum/lesson-plans/:id` | curriculum.read.daycare |
| PATCH | `/curriculum/lesson-plans/:id` | curriculum.create.daycare |
| GET | `/curriculum/lesson-plans/:id/guide` | curriculum.read.daycare |
| PATCH | `/curriculum/lesson-plans/:id/guide-position` | curriculum.read.daycare |
| GET | `/curriculum/lesson-plans/:id/interactions` | curriculum.read.daycare |
| POST | `/curriculum/lesson-plans/:id/presence` | curriculum.read.daycare |
| POST | `/curriculum/lesson-plans/:id/steps` | curriculum.create.daycare |
| POST | `/curriculum/lesson-plans/:id/transition` | curriculum.create.daycare |
| POST | `/curriculum/lesson-plans/bulk` | curriculum.create.daycare |
| DELETE | `/curriculum/lesson-steps/:id` | curriculum.create.daycare |
| PATCH | `/curriculum/lesson-steps/:id` | curriculum.create.daycare |
| PUT | `/curriculum/lesson-steps/:stepId/interactive` | curriculum.create.daycare |
| GET | `/curriculum/objectives` | curriculum.read.daycare |
| POST | `/curriculum/objectives` | curriculum.create.daycare |
| GET | `/curriculum/overview` | curriculum.read.daycare |
| GET | `/curriculum/periods` | curriculum.read.daycare |
| POST | `/curriculum/periods` | curriculum.create.daycare |

## Dashboard

| Method | Path | Access |
| --- | --- | --- |
| GET | `/dashboard` | reports.read.daycare |

## Data Exports

| Method | Path | Access |
| --- | --- | --- |
| GET | `/data-exports` | reports.export.daycare |
| POST | `/data-exports` | reports.export.daycare |
| GET | `/data-exports/:id` | reports.export.daycare |
| GET | `/data-exports/:id/download` | reports.export.daycare |

## Documents

| Method | Path | Access |
| --- | --- | --- |
| GET | `/documents` | Authenticated |
| GET | `/documents/:slug` | Authenticated |
| GET | `/documents/:slug/pdf` | Authenticated |

## Expense Categories

| Method | Path | Access |
| --- | --- | --- |
| GET | `/expense-categories` | expenses.read.daycare OR expenses.manage.daycare |
| POST | `/expense-categories` | expenses.manage.daycare |

## Expenses

| Method | Path | Access |
| --- | --- | --- |
| GET | `/expenses` | expenses.read.daycare |
| POST | `/expenses` | expenses.manage.daycare |
| POST | `/expenses/:id/review` | finance.manage.daycare |
| POST | `/expenses/bulk` | finance.manage.daycare |

## Exports

| Method | Path | Access |
| --- | --- | --- |
| GET | `/exports/:resource` | Authenticated |
| GET | `/exports/platform/:resource` | Platform only · authenticated |

## Fee Plans

| Method | Path | Access |
| --- | --- | --- |
| GET | `/fee-plans` | finance.read.daycare |
| POST | `/fee-plans` | finance.manage.daycare |

## Finance

| Method | Path | Access |
| --- | --- | --- |
| GET | `/finance/aging` | finance.read.daycare |
| GET | `/finance/export/invoices` | finance.reports.daycare |
| GET | `/finance/overview` | finance.read.daycare |
| GET | `/finance/reports` | finance.reports.daycare |
| GET | `/finance/statements/:guardianId` | finance.read.daycare |

## Forms

| Method | Path | Access |
| --- | --- | --- |
| GET | `/forms` | forms.read.daycare OR forms.submissions.review.daycare |
| POST | `/forms` | forms.manage.daycare |
| GET | `/forms/:id` | forms.read.daycare OR forms.manage.daycare |
| PATCH | `/forms/:id` | forms.manage.daycare |
| POST | `/forms/:id/archive` | forms.manage.daycare |
| POST | `/forms/:id/publish` | forms.manage.daycare |
| GET | `/forms/:id/submissions` | forms.submissions.review.daycare |
| POST | `/forms/:id/submit` | parent.forms.submit.own OR forms.read.daycare OR guardians.manage.daycare |
| POST | `/forms/:id/uploads` | parent.forms.submit.own OR forms.read.daycare OR forms.manage.daycare |
| POST | `/forms/:id/uploads/:assetId/complete` | parent.forms.submit.own OR forms.read.daycare OR forms.manage.daycare |
| POST | `/forms/:id/versions` | forms.manage.daycare |
| POST | `/forms/bulk` | forms.manage.daycare |
| POST | `/forms/submissions/:id/review` | forms.submissions.review.daycare |

## Gate

| Method | Path | Access |
| --- | --- | --- |
| POST | `/gate/:slug/arrive` | Public |
| GET | `/gate/:slug/brand` | Public |
| POST | `/gate/:slug/collect` | Public |
| POST | `/gate/:slug/signin` | Public |
| GET | `/gate/scans` | collections.record.daycare |
| POST | `/gate/scans/:id/release` | collections.record.daycare |

## Guardians

| Method | Path | Access |
| --- | --- | --- |
| POST | `/guardians/:id/statement-link` | finance.invoice.issue.daycare |

## Incident Actions

| Method | Path | Access |
| --- | --- | --- |
| PATCH | `/incident-actions/:id` | safety.manage.daycare |

## Incidents

| Method | Path | Access |
| --- | --- | --- |
| GET | `/incidents` | safety.read.daycare |
| POST | `/incidents` | safety.report.daycare OR safety.manage.daycare |
| GET | `/incidents/:id` | safety.read.daycare |
| PATCH | `/incidents/:id` | safety.manage.daycare |
| POST | `/incidents/:id/actions` | safety.manage.daycare |
| POST | `/incidents/:id/notify-guardians` | safety.manage.daycare |
| POST | `/incidents/bulk` | safety.manage.daycare |

## Internal

| Method | Path | Access |
| --- | --- | --- |
| GET | `/internal/subscription-reminders` | Public |

## Inventory

| Method | Path | Access |
| --- | --- | --- |
| GET | `/inventory` | inventory.read.daycare |
| POST | `/inventory` | inventory.manage.daycare |
| PATCH | `/inventory/:id` | inventory.manage.daycare |
| GET | `/inventory/:id/transactions` | inventory.read.daycare |
| POST | `/inventory/:id/transactions` | inventory.manage.daycare |
| POST | `/inventory/bulk` | inventory.manage.daycare |

## Invoices

| Method | Path | Access |
| --- | --- | --- |
| GET | `/invoices` | finance.read.daycare |
| POST | `/invoices` | finance.invoice.create.daycare |
| GET | `/invoices/:id` | finance.read.daycare |
| PATCH | `/invoices/:id` | finance.invoice.issue.daycare |
| POST | `/invoices/:id/issue` | finance.invoice.issue.daycare |
| POST | `/invoices/:id/payfast-link` | finance.payment.record.daycare |
| POST | `/invoices/:id/remind` | finance.invoice.issue.daycare |
| POST | `/invoices/:id/write-off` | finance.manage.daycare |
| POST | `/invoices/bulk` | finance.invoice.issue.daycare |
| POST | `/invoices/generate` | finance.invoice.create.daycare |

## Learner Attendance

| Method | Path | Access |
| --- | --- | --- |
| GET | `/learner-attendance` | attendance.read.daycare OR attendance.read.assigned |
| POST | `/learner-attendance/absence` | attendance.record.assigned OR attendance.record.daycare |
| GET | `/learner-attendance/adjustments` | attendance.correct.daycare |
| POST | `/learner-attendance/adjustments` | attendance.record.assigned OR attendance.record.daycare |
| POST | `/learner-attendance/adjustments/:id/approve` | attendance.correct.daycare |
| GET | `/learner-attendance/bring-options/:learnerId` | attendance.record.assigned OR attendance.record.daycare |
| POST | `/learner-attendance/check-in` | attendance.record.assigned OR attendance.record.daycare |
| POST | `/learner-attendance/check-out` | attendance.record.assigned OR attendance.record.daycare |
| GET | `/learner-attendance/current-presence` | attendance.read.daycare |
| PATCH | `/learner-attendance/record/:id/bringer` | attendance.record.assigned OR attendance.record.daycare |
| POST | `/learner-attendance/record/:id/manual-release` | collections.manage.daycare |
| POST | `/learner-attendance/register` | attendance.record.assigned OR attendance.record.daycare |
| GET | `/learner-attendance/reports` | attendance.reports.daycare |

## Learners

| Method | Path | Access |
| --- | --- | --- |
| GET | `/learners` | learners.read.daycare OR learners.read.assigned |
| POST | `/learners` | learners.create.daycare |
| GET | `/learners/:id` | learners.read.daycare OR learners.read.assigned |
| PATCH | `/learners/:id` | learners.update.daycare OR learners.update.assigned |
| POST | `/learners/:id/archive` | learners.archive.daycare |
| POST | `/learners/:id/collection-hold` | collections.manage.daycare |
| GET | `/learners/:id/collections` | collections.read.daycare |
| POST | `/learners/:id/collections` | collections.record.daycare |
| POST | `/learners/:id/collections/deny` | collections.record.daycare |
| GET | `/learners/:id/consents` | consent.read.daycare OR learners.read.daycare |
| GET | `/learners/:id/daily-reports` | learners.read.daycare OR learners.read.assigned |
| POST | `/learners/:id/daily-reports` | attendance.record.assigned OR learners.update.daycare |
| PATCH | `/learners/:id/daily-reports/:reportId` | attendance.record.assigned OR learners.update.daycare |
| GET | `/learners/:id/documents` | learners.read.daycare OR learners.read.assigned |
| POST | `/learners/:id/documents` | learners.update.daycare |
| GET | `/learners/:id/finance` | finance.read.daycare |
| GET | `/learners/:id/guardians` | guardians.read.daycare OR guardians.read.assigned |
| POST | `/learners/:id/guardians` | guardians.manage.daycare |
| PATCH | `/learners/:id/guardians/:linkId` | guardians.manage.daycare |
| GET | `/learners/:id/live-checks` | assessments.read.daycare OR assessments.read.assigned OR learners.read.daycare OR learners.read.assigned |
| GET | `/learners/:id/medical` | medical.read.daycare |
| POST | `/learners/:id/medical` | medical.manage.daycare |
| GET | `/learners/:id/portfolio` | portfolio.read.assigned OR learners.read.daycare |
| POST | `/learners/:id/portfolio` | portfolio.manage.assigned OR learners.update.daycare |
| GET | `/learners/:id/progress` | assessments.read.daycare OR assessments.read.assigned OR parent.read.own |
| GET | `/learners/:id/timeline` | learners.read.daycare OR learners.read.assigned |
| POST | `/learners/bulk` | learners.archive.daycare OR learners.update.daycare |

## Learning Modules

| Method | Path | Access |
| --- | --- | --- |
| GET | `/learning-modules` | curriculum.read.daycare |
| POST | `/learning-modules` | curriculum.create.daycare |
| DELETE | `/learning-modules/:id` | curriculum.create.daycare |
| GET | `/learning-modules/:id` | curriculum.read.daycare |
| PATCH | `/learning-modules/:id` | curriculum.create.daycare |
| POST | `/learning-modules/:id/plans` | curriculum.create.daycare |
| DELETE | `/learning-modules/:id/plans/:planId` | curriculum.create.daycare |
| POST | `/learning-modules/:id/plans/reorder` | curriculum.create.daycare |
| GET | `/learning-modules/:id/teacher-guide` | curriculum.read.daycare |

## Leave

| Method | Path | Access |
| --- | --- | --- |
| GET | `/leave` | leave.read.daycare OR leave.request.own |
| POST | `/leave` | leave.request.own OR leave.manage.daycare |
| POST | `/leave/:id/review` | leave.manage.daycare |
| POST | `/leave/bulk` | leave.manage.daycare |

## Legal

| Method | Path | Access |
| --- | --- | --- |
| GET | `/legal/acceptance` | Authenticated |
| POST | `/legal/acceptance` | organisation.settings.manage |

## Media

| Method | Path | Access |
| --- | --- | --- |
| GET | `/media/assets` | media.read.daycare |
| DELETE | `/media/assets/:id` | media.manage.daycare |
| POST | `/media/assets/:id/complete` | media.upload.daycare |
| POST | `/media/assets/bulk` | media.manage.daycare |
| GET | `/media/config` | media.read.daycare |
| GET | `/media/object` | Authenticated |
| POST | `/media/uploads` | media.upload.daycare |

## Notifications

| Method | Path | Access |
| --- | --- | --- |
| GET | `/notifications` | Authenticated |
| POST | `/notifications/:id/read` | Authenticated |
| POST | `/notifications/read-all` | Authenticated |
| GET | `/notifications/unread-count` | Authenticated |

## Nursery Rhyme Audio

| Method | Path | Access |
| --- | --- | --- |
| GET | `/nursery-rhyme-audio` | curriculum.read.daycare OR platform.settings.manage |
| PATCH | `/nursery-rhyme-audio` | organisation.settings.manage |
| DELETE | `/nursery-rhyme-audio/:id` | organisation.settings.manage |

## Onboarding

| Method | Path | Access |
| --- | --- | --- |
| GET | `/onboarding/checklist` | organisation.read.daycare |

## Organisation

| Method | Path | Access |
| --- | --- | --- |
| GET | `/organisation/themes` | organisation.read.daycare |
| POST | `/organisation/themes` | organisation.update.daycare |
| DELETE | `/organisation/themes/:id` | organisation.update.daycare |
| PATCH | `/organisation/themes/:id` | organisation.update.daycare |
| POST | `/organisation/themes/:id/apply` | organisation.update.daycare |

## Organisations

| Method | Path | Access |
| --- | --- | --- |
| GET | `/organisations/current` | organisation.read.daycare |
| PATCH | `/organisations/current` | organisation.update.daycare |
| GET | `/organisations/current/settings` | organisation.read.daycare |
| PATCH | `/organisations/current/settings` | organisation.settings.manage |

## Parent

| Method | Path | Access |
| --- | --- | --- |
| POST | `/parent/absence` | parent.absence.report.own |
| GET | `/parent/announcements` | parent.read.own |
| GET | `/parent/children` | parent.read.own |
| GET | `/parent/children/:id` | parent.read.own |
| POST | `/parent/children/:id/absence` | parent.absence.report.own |
| GET | `/parent/children/:id/assessments` | parent.read.own |
| GET | `/parent/children/:id/attendance` | parent.read.own |
| GET | `/parent/children/:id/calendar` | parent.read.own |
| GET | `/parent/children/:id/collections` | parent.read.own |
| GET | `/parent/children/:id/collectors` | parent.read.own |
| POST | `/parent/children/:id/collectors` | parent.read.own |
| DELETE | `/parent/children/:id/collectors/:collectorId` | parent.read.own |
| POST | `/parent/children/:id/collectors/:collectorId/pin` | parent.read.own |
| GET | `/parent/children/:id/daily-reports` | parent.read.own |
| GET | `/parent/children/:id/invoices` | parent.finance.read.own |
| GET | `/parent/children/:id/observations` | parent.read.own |
| GET | `/parent/children/:id/portfolio` | parent.read.own |
| GET | `/parent/children/:id/progress` | parent.read.own |
| GET | `/parent/collection-approvals` | parent.read.own |
| POST | `/parent/collection-approvals/:id/respond` | parent.read.own |
| GET | `/parent/consents` | parent.read.own |
| POST | `/parent/finance/statement/pay` | parent.finance.read.own |
| GET | `/parent/finance/summary` | parent.finance.read.own |
| GET | `/parent/forms` | parent.forms.submit.own |
| GET | `/parent/invoices/:id` | parent.finance.read.own |
| POST | `/parent/invoices/:id/pay` | parent.finance.read.own |
| POST | `/parent/my-gate-code` | parent.read.own |
| POST | `/parent/observations/:id/read` | parent.read.own |
| GET | `/parent/overview` | parent.read.own |
| GET | `/parent/pickup` | parent.read.own |
| GET | `/parent/reactions` | parent.read.own |
| POST | `/parent/reactions` | parent.read.own |
| POST | `/parent/reports/:id/read` | parent.read.own |
| POST | `/parent/visit` | parent.read.own |

## Payments

| Method | Path | Access |
| --- | --- | --- |
| GET | `/payments` | finance.read.daycare |
| POST | `/payments` | finance.payment.record.daycare |
| POST | `/payments/:id/reconcile` | finance.payment.reconcile.daycare |
| POST | `/payments/:id/reverse` | finance.manage.daycare |

## Platform

| Method | Path | Access |
| --- | --- | --- |
| GET | `/platform/ads` | Platform only · platform.ads.manage |
| POST | `/platform/ads` | Platform only · platform.ads.manage |
| DELETE | `/platform/ads/:id` | Platform only · platform.ads.manage |
| PATCH | `/platform/ads/:id` | Platform only · platform.ads.manage |
| POST | `/platform/ads/:id/duplicate` | Platform only · platform.ads.manage |
| GET | `/platform/ads/:id/stats` | Platform only · platform.ads.manage |
| GET | `/platform/ads/stats/overview` | Platform only · platform.ads.manage |
| GET | `/platform/audit-events` | Platform only · platform.audit.read |
| GET | `/platform/backups` | Platform only · platform.health.read |
| POST | `/platform/broadcast` | Platform only · platform.organisations.manage |
| PATCH | `/platform/documents/:slug` | Platform only · platform.settings.manage |
| GET | `/platform/features` | Platform only · platform.organisations.read |
| PATCH | `/platform/features/:key` | Platform only · platform.features.manage |
| GET | `/platform/fraud-alerts` | Platform only · platform.audit.read |
| PATCH | `/platform/fraud-alerts/:id` | Platform only · platform.organisations.manage |
| POST | `/platform/fraud-scan` | Platform only · platform.organisations.manage |
| GET | `/platform/health` | Platform only · platform.health.read |
| GET | `/platform/item-analysis` | Platform only · platform.organisations.read |
| GET | `/platform/organisations` | Platform only · platform.organisations.read |
| POST | `/platform/organisations` | Platform only · platform.organisations.manage |
| GET | `/platform/organisations/:id` | Platform only · platform.organisations.read |
| PATCH | `/platform/organisations/:id` | Platform only · platform.organisations.manage |
| GET | `/platform/organisations/:id/payment-account` | Platform only · platform.organisations.read |
| PUT | `/platform/organisations/:id/payment-account` | Platform only · platform.organisations.manage |
| POST | `/platform/organisations/:id/restore` | Platform only · platform.organisations.manage |
| GET | `/platform/organisations/:id/setup-fee` | Platform only · platform.organisations.read |
| POST | `/platform/organisations/:id/setup-fee/manual-payment` | Platform only · platform.subscriptions.manage |
| POST | `/platform/organisations/:id/setup-fee/waive` | Platform only · platform.subscriptions.manage |
| POST | `/platform/organisations/:id/subscription` | Platform only · platform.subscriptions.manage |
| POST | `/platform/organisations/:id/subscription/checkout` | Platform only · platform.subscriptions.manage |
| POST | `/platform/organisations/:id/subscription/manual-payment` | Platform only · platform.subscriptions.manage |
| POST | `/platform/organisations/:id/suspend` | Platform only · platform.organisations.manage |
| POST | `/platform/organisations/bulk` | Platform only · platform.organisations.manage |
| GET | `/platform/overview` | Platform only · platform.organisations.read |
| GET | `/platform/plans` | Platform only · platform.subscriptions.read |
| POST | `/platform/plans` | Platform only · platform.subscriptions.manage |
| PATCH | `/platform/plans/:id` | Platform only · platform.subscriptions.manage |
| GET | `/platform/search` | Platform only · platform.organisations.read |
| GET | `/platform/settings` | Platform only · platform.organisations.read |
| PATCH | `/platform/settings` | Platform only · platform.settings.manage |
| GET | `/platform/settlements` | Platform only · platform.subscriptions.manage |
| POST | `/platform/settlements/payout` | Platform only · platform.subscriptions.manage |
| GET | `/platform/settlements/payouts` | Platform only · platform.subscriptions.manage |
| POST | `/platform/settlements/payouts/:id/void` | Platform only · platform.subscriptions.manage |
| POST | `/platform/storage/check` | Platform only · platform.settings.manage |
| POST | `/platform/subscription-invoices/:id/mark-paid` | Platform only · platform.subscriptions.manage |
| POST | `/platform/subscription-invoices/:id/refund` | Platform only · platform.subscriptions.manage |
| POST | `/platform/subscription-invoices/:id/void` | Platform only · platform.subscriptions.manage |
| GET | `/platform/subscriptions` | Platform only · platform.subscriptions.read |
| POST | `/platform/subscriptions/:id/cancel` | Platform only · platform.subscriptions.manage |
| POST | `/platform/subscriptions/:id/period` | Platform only · platform.subscriptions.manage |
| POST | `/platform/subscriptions/:id/waive` | Platform only · platform.subscriptions.manage |
| POST | `/platform/subscriptions/sweep` | Platform only · platform.subscriptions.manage |
| GET | `/platform/support-cases` | Platform only · platform.support.manage |
| POST | `/platform/support-cases` | Platform only · platform.support.manage |
| PATCH | `/platform/support-cases/:id` | Platform only · platform.support.manage |
| GET | `/platform/telemetry` | Platform only · platform.health.read |
| GET | `/platform/users` | Platform only · platform.organisations.read |
| GET | `/platform/users/:id` | Platform only · platform.organisations.read |
| PATCH | `/platform/users/:id` | Platform only · platform.organisations.manage |
| POST | `/platform/users/:id/impersonate` | Platform only · platform.impersonate.manage |
| POST | `/platform/users/:id/memberships` | Platform only · platform.organisations.manage |
| DELETE | `/platform/users/:id/memberships/:membershipId` | Platform only · platform.organisations.manage |
| DELETE | `/platform/users/:id/memberships/:membershipId/roles/:roleId` | Platform only · platform.organisations.manage |
| POST | `/platform/users/:id/reset-password` | Platform only · platform.organisations.manage |
| POST | `/platform/users/:id/revoke-sessions` | Platform only · platform.organisations.manage |
| POST | `/platform/users/:id/status` | Platform only · platform.organisations.manage |
| POST | `/platform/users/bulk` | Platform only · platform.organisations.manage |

## Platform Access

| Method | Path | Access |
| --- | --- | --- |
| GET | `/platform-access` | audit.read.daycare |

## Presentations

| Method | Path | Access |
| --- | --- | --- |
| DELETE | `/presentations/responses/learner/:learnerId` | organisation.settings.manage |
| GET | `/presentations/sessions` | curriculum.read.daycare |
| POST | `/presentations/sessions` | curriculum.create.daycare |
| GET | `/presentations/sessions/:id` | curriculum.read.daycare |
| POST | `/presentations/sessions/:id/close` | curriculum.create.daycare |
| GET | `/presentations/sessions/:id/export.csv` | curriculum.read.daycare |
| POST | `/presentations/sessions/:id/responses` | curriculum.read.daycare OR curriculum.create.daycare |
| GET | `/presentations/sessions/:id/results` | curriculum.read.daycare |
| GET | `/presentations/sessions/:id/roster` | curriculum.read.daycare |

## Public

| Method | Path | Access |
| --- | --- | --- |
| POST | `/public/auth/verify-email` | Public |
| POST | `/public/auth/verify-email/resend` | Public |
| GET | `/public/daycares/:slug` | Public |
| GET | `/public/daycares/:slug/enquiry-form` | Public |
| GET | `/public/daycares/by-domain/:host` | Public |
| GET | `/public/documents/:slug` | Public |
| GET | `/public/documents/:slug/pdf` | Public |
| POST | `/public/enquiries` | Public |
| GET | `/public/forms/:orgSlug/:formSlug` | Public |
| POST | `/public/forms/:orgSlug/:formSlug/submit` | Public |
| POST | `/public/forms/:orgSlug/:formSlug/uploads` | Public |
| POST | `/public/forms/:orgSlug/:formSlug/uploads/:assetId/complete` | Public |
| POST | `/public/payfast/itn` | Public |
| GET | `/public/payfast/return` | Public |
| GET | `/public/platform` | Public |
| GET | `/public/rhyme-audio` | Public |
| POST | `/public/signup` | Public |
| POST | `/public/telemetry` | Public |

## Push

| Method | Path | Access |
| --- | --- | --- |
| GET | `/push/preferences` | Authenticated |
| PATCH | `/push/preferences` | Authenticated |
| GET | `/push/public-key` | Authenticated |
| POST | `/push/subscribe` | Authenticated |
| POST | `/push/unsubscribe` | Authenticated |

## Reports

| Method | Path | Access |
| --- | --- | --- |
| GET | `/reports` | reports.read.daycare OR reports.read.assigned |
| GET | `/reports/:key` | reports.read.daycare OR reports.read.assigned |
| GET | `/reports/collection-patterns` | collections.read.daycare |
| POST | `/reports/engagement/nudge` | organisation.settings.manage |
| POST | `/reports/engagement/nudge-all` | organisation.settings.manage |
| GET | `/reports/engagement/quiet` | reports.read.daycare |
| GET | `/reports/family-onboarding` | reports.read.daycare |
| POST | `/reports/jobs` | reports.export.daycare |

## Safety

| Method | Path | Access |
| --- | --- | --- |
| GET | `/safety/compliance` | safety.read.daycare |
| GET | `/safety/overview` | safety.read.daycare |

## Search

| Method | Path | Access |
| --- | --- | --- |
| GET | `/search` | Authenticated |

## Shifts

| Method | Path | Access |
| --- | --- | --- |
| GET | `/shifts` | shifts.read.daycare OR shifts.read.assigned |
| POST | `/shifts` | shifts.create.daycare |
| PATCH | `/shifts/:id` | shifts.create.daycare |
| POST | `/shifts/:id/approve` | shifts.approve.daycare |
| POST | `/shifts/:id/cancel` | shifts.create.daycare |
| POST | `/shifts/bulk` | shifts.create.daycare OR shifts.approve.daycare |

## Staff

| Method | Path | Access |
| --- | --- | --- |
| GET | `/staff` | staff.read.daycare |
| POST | `/staff` | staff.manage.daycare |
| GET | `/staff/:id` | staff.read.daycare |
| PATCH | `/staff/:id` | staff.manage.daycare |
| POST | `/staff/:id/classrooms` | staff.manage.daycare |
| GET | `/staff/:id/documents` | staff.read.daycare |
| POST | `/staff/:id/documents` | staff.manage.daycare |
| POST | `/staff/:id/documents/:documentId/verify` | staff.manage.daycare |
| POST | `/staff/:id/training` | staff.manage.daycare |
| GET | `/staff/activity-summary` | reports.read.daycare OR staff.read.daycare OR staff_attendance.record.own |
| POST | `/staff/bulk` | staff.manage.daycare |
| GET | `/staff/eligible` | staff.manage.daycare |
| GET | `/staff/morning` | curriculum.create.daycare OR assessments.create.assigned OR attendance.record.assigned OR attendance.record.daycare OR staff_attendance.record.daycare OR staff_attendance.record.own |
| GET | `/staff/overview` | staff.read.daycare |
| GET | `/staff/today` | curriculum.create.daycare OR assessments.create.assigned OR attendance.record.assigned OR attendance.record.daycare OR staff_attendance.record.daycare OR staff_attendance.record.own |

## Staff Attendance

| Method | Path | Access |
| --- | --- | --- |
| GET | `/staff-attendance` | staff_attendance.read.daycare |
| POST | `/staff-attendance/break-end` | staff_attendance.record.own OR staff_attendance.record.daycare |
| POST | `/staff-attendance/break-start` | staff_attendance.record.own OR staff_attendance.record.daycare |
| POST | `/staff-attendance/clock-in` | staff_attendance.record.own OR staff_attendance.record.daycare |
| POST | `/staff-attendance/clock-out` | staff_attendance.record.own OR staff_attendance.record.daycare |
| POST | `/staff-attendance/events` | staff_attendance.correct.daycare |
| GET | `/staff-attendance/me` | staff_attendance.record.own OR staff_attendance.read.assigned OR staff_attendance.read.daycare |
| GET | `/staff-attendance/summary` | staff_attendance.read.daycare |

## Suppliers

| Method | Path | Access |
| --- | --- | --- |
| GET | `/suppliers` | expenses.read.daycare OR expenses.manage.daycare |
| POST | `/suppliers` | expenses.manage.daycare |

## Tasks

| Method | Path | Access |
| --- | --- | --- |
| GET | `/tasks` | tasks.read.own OR tasks.read.daycare |
| POST | `/tasks` | tasks.read.own OR tasks.manage.daycare |
| GET | `/tasks/:id` | tasks.read.own OR tasks.read.daycare |
| PATCH | `/tasks/:id` | tasks.read.own OR tasks.manage.daycare |
| POST | `/tasks/:id/checklist` | tasks.read.own OR tasks.manage.daycare |
| DELETE | `/tasks/:id/checklist/:itemId` | tasks.read.own OR tasks.manage.daycare |
| PATCH | `/tasks/:id/checklist/:itemId` | tasks.read.own OR tasks.manage.daycare |
| POST | `/tasks/:id/comments` | tasks.read.own OR tasks.read.daycare |
| POST | `/tasks/bulk` | tasks.manage.daycare |
| GET | `/tasks/overview/counts` | tasks.read.own OR tasks.read.daycare |

## Templates

| Method | Path | Access |
| --- | --- | --- |
| GET | `/templates` | curriculum.read.daycare OR assessments.read.daycare OR announcements.read.daycare |
| POST | `/templates` | curriculum.create.daycare OR assessments.create.assigned OR announcements.manage.daycare |
| DELETE | `/templates/:id` | curriculum.create.daycare OR assessments.create.assigned OR announcements.manage.daycare |

## Timesheets

| Method | Path | Access |
| --- | --- | --- |
| GET | `/timesheets` | timesheets.read.daycare |
| POST | `/timesheets/:id/transition` | timesheets.approve.daycare |
| POST | `/timesheets/generate` | timesheets.approve.daycare |

## Website

| Method | Path | Access |
| --- | --- | --- |
| GET | `/website` | website.read.daycare |
| PATCH | `/website` | website.manage.daycare |
| GET | `/website/addresses` | website.read.daycare |
| POST | `/website/domains` | website.manage.daycare |
| DELETE | `/website/domains/:id` | website.manage.daycare |
| GET | `/website/domains/:id` | website.read.daycare |
| POST | `/website/domains/:id/verify` | website.manage.daycare |
| POST | `/website/publish` | website.manage.daycare |
| POST | `/website/unpublish` | website.manage.daycare |

## Whiteboards

| Method | Path | Access |
| --- | --- | --- |
| GET | `/whiteboards` | curriculum.read.daycare OR curriculum.create.daycare |
| POST | `/whiteboards` | curriculum.create.daycare |
| DELETE | `/whiteboards/:id` | curriculum.create.daycare |
| GET | `/whiteboards/:id` | curriculum.read.daycare OR curriculum.create.daycare |
| PATCH | `/whiteboards/:id` | curriculum.create.daycare |
| GET | `/whiteboards/:id/presence` | curriculum.read.daycare OR curriculum.create.daycare |
| POST | `/whiteboards/:id/presence` | curriculum.read.daycare OR curriculum.create.daycare |
| GET | `/whiteboards/:id/snapshots` | curriculum.read.daycare OR curriculum.create.daycare |
| POST | `/whiteboards/:id/snapshots` | curriculum.create.daycare |
| POST | `/whiteboards/:id/snapshots/:sid/restore` | curriculum.create.daycare |
| PUT | `/whiteboards/:id/state` | curriculum.create.daycare |

## Common status codes

| Status | Meaning |
| --- | --- |
| 200 | Success |
| 201 | Created |
| 401 | Not authenticated, invalid credentials or expired session |
| 403 | Forbidden, CSRF failure, suspended account or tenant mismatch |
| 404 | Record not found or not visible in the active organisation |
| 409 | Conflict with the current state (duplicate, invalid transition) |
| 422 | Validation error; `error.details` lists the fields |
| 429 | Rate limited |
| 500 | Unexpected error; quote the `requestId` when reporting it |
