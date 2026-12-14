# Search targets and landing pages

This map records which search intent each public page serves. Keywords are
targets, not guarantees of ranking or traffic. Review real queries in Google
Search Console monthly and adjust titles, headings and links from evidence.

| Search intent | Landing page | Notes |
|---|---|---|
| ECD app | `/ecd-app/` | Installable PWA on Android, iPhone and desktop. |
| ECD app South Africa | `/ecd-app/` | ZAR pricing, South African centres, offline packs. |
| ECD management app / app with everything | `/ecd-management-app/` | Whole-centre modules in one workspace. |
| ECD management software South Africa | `/` (homepage) | Primary title and H1 target. |
| Daycare / preschool management software | `/` and `/ecd-management-app/` | Synonyms in metadata and copy. |
| Child management app | `/child-management-app/` | Learner records, medical visibility, guardians, collectors. |
| Teaching app / preschool curriculum app | `/teaching-app/` | Guides, whiteboards, rhymes, books, observations. |
| Nursery rhymes app | `/nursery-rhymes-app/` | 33 rhymes, lyrics reader, audio where attached. |
| Child collection verification / SafeGate | `/features/safegate/` | QR, collector PIN, linked children, staff release. |
| Attendance register software | `/features/attendance/` | Daily register and gate presence. |
| Parent communication app | `/features/parent-communication/` | Reports, announcements, forms, consent. |
| Preschool fees / finance software | `/features/financial-management/` | ZAR invoices and PayFast. |

## Rules

- One primary intent per page. Titles, H1s and descriptions must match the
  visible content.
- Do not target misspellings directly or add hidden keyword text. Search
  engines handle spelling variants.
- Do not claim registration certification, DBE approval, identity document
  verification, invented ratings or guaranteed rankings.
- Every page links to the free trial and to its feature detail page.
- Add new pages to the sitemap generator, `vercel.json` routes, precache
  generation and the marketing tests in the same change.
