# Grace BJJ Kids

A welcome page for families, a coloring-sheet page, and a staff planner for class. The staff planner is the Grace BJJ Kids program: 45-minute classes, 5:30–6:15 PM PT, on the 2nd and 4th Tuesday of each month. The first class is Tuesday, October 27, 2026.

## Pages

| Address | Who can open it |
| --- | --- |
| `/` | Anyone. Grace BJJ home: adult class, kids link, schedule, affiliation. |
| `/kids/` | Anyone. Kids welcome page. Old `/#cost` and `/#whats-grace` links land here. |
| `/coloring/` | Anyone. Print a coloring sheet with a child's name. |
| `/login/` | Teachers and admins. |
| `/app/` | Teachers and admins, after login. |

The live site is served from the Debian host described in [DEPLOY.md](DEPLOY.md). Opening the files on disk still shows the splash and the coloring page. The planner and the camera need the attendance server, because those pages ask `/api/bootstrap` before they draw.

## Home and kids pages

`/` is the Grace BJJ home page. Adult class facts (schedule, instructor, who can come, and the giving ask) live in `adult-class.json`. Leave a field empty instead of guessing. The instructor line is Pastor Pierre Rosa, brown belt, 4 stripes. The co-instructor line is Rick Herrman, purple belt. That rank lives in `coInstructor.rank`. Do not draw a belt graphic. `/kids/` is the kids welcome page: logo, values, class calendar, age groups, potty notice, gi, and practice video. A large button goes to the coloring sheets. Teacher login is a small link.

The kids page shows the church address and an email for questions. Phone and a sign-up link are not on the page yet. Add those in the `PUBLIC_INFO` object in `kids/index.html`. A value left as `""` stays hidden.

## Enrollment and waiver

`/waiver/` is the adult enrollment form (ages 11 and up). `/kids/waiver/` is the parent form for the kids class. Both can be printed. Saving a submission is on (`waiverSubmissionsEnabled` in `waiver-config.json`). The paragraphs families agree to are in that same file under `copy`, and the HTML pages show those words. Dakota approved this wording for release. Later wording edits belong in `copy`. Admins review saved forms at `/app/waivers/`. A logged-in teacher can open one signed form from the roster, including the signature and medical notes. The full list and the spreadsheet stay with admins.

A student's class card opens `/p/#` plus a long random code. The code is not a sequential id. A parent enters the child's birth month and day before the page shows that one child's first name, age group, belt, stripes, recent techniques in plain words, attendance count, next class date, progress, and waiver status. Skipped techniques are left off. The next class is the 2nd or 4th Tuesday, 5:30–6:15 PM PT, or the adult Tuesday and Thursday time for an adult card, including a skip or a make-up on the calendar. It does not show medical notes, the birthday, other students, instructor names, the roster, the waitlist, or staff notes. Staff can replace or turn off the code. Logged-in staff who scan the same code in the app still get check-in. The kids waitlist flag stays off.

The kids class holds 12 students ages 3–10 across both groups. That count is the roster plus kids forms that are not yet on the roster. The same child is not counted twice. An admin can change the number in the staff app. Teachers cannot. The kids page shows spots left only while submissions are on. When the class is full, the kids form stops taking another submission. The adult class has no cap.

A kids waitlist can be turned on separately with `waitlistEnabled` in `waiver-config.json`. It is off. When it is on and the class is full, a family can join from the kids form. The age group comes from the child's age or date of birth, and the parent confirms it. Ages 3–6 and 7–10 each have their own first-come list. The class size stays one combined cap. Admins review them at `/app/waitlist/`. All is the default and lists every family by the date they joined, with each child’s place in their own age group. The page can also show only 3–6 or only 7–10. The CSV matches the list on screen. When a spot opens, the admin banner names the next family in each group, and the admin chooses which group to fill. Teachers cannot open the list. The site does not assign the spot or email or text families.

## Coloring sheets

Parents pick a built-in sheet, type a child's name, optionally pick a belt color to color in, and add a move of the week. Print or save a PDF from the browser. If a teacher sets “this week's sheet” in the staff app, the coloring page shows that caption. The public API returns only a sheet id and a caption, plus sheets an admin has published. It does not return student names, attendance, or notes.

## Staff app

Log in at `/login/`, then the planner opens at `/app/`.

### Age groups

- **3–6 Mighty Mites** — positions and movement. Kids this age must be fully potty trained. Sparring starts off for this group, and a kid still needs at least one stripe plus enough adults before it is turned on.
- **7–10 Pee Wees** — partner drills, escapes, sweeps, passes, and a slow americana and armbar from mount. Warm-up counts stay as written.

**Load first class plan** is the toddler intro (ages 3–5). It stays as a preset.

### Class shape

Every class opens with a short prayer, then line up by rank and bow in, warm up, base (forward roll, backward roll, hip escape), one technique theme, a water break, then sparring or positional drilling, then a game, then bow out. The prayer is the first 2 minutes: thanks, good use of the gift, and prayer for someone who needs it. A fresh plan uses a 3 minute warm-up so class still runs 5:30–6:15. The technique block is the long one. Steps, the partner drill, the prayer, and any safety note print on the plan.

The lesson keeps its minutes first. The opening prayer stays at 2 minutes. If the clock is tight, warm-up and base shrink before the lesson does. The closing game can shrink to about 3 minutes and stays on the plan when you asked for a game. Extra minutes go to the lesson.

Auto theme picks the position that has gone the longest without being taught. You can lock a theme. Live sparring is for any age group, including 3–6, when a student has at least one stripe and enough adults are supervising for the 4:1 ratio. A 3–6 plan starts with sparring off. Otherwise that block is positional drilling.

### Roster, progress, and attendance

The roster, belts, stripes, class log, technique levels, and notes are stored on the server and shared by every logged-in teacher. An admin adds and edits students and logins. A teacher can take attendance, set levels, and write notes.

**Review** is for right after class. Tap who was here, tap a level (Introduced, Practicing, Can do it with help, Can do it on their own), and save. Saving marks that class taught. Kids who were there, and who did not already have a level, are marked Introduced.

**Progress** shows coverage for the age group on screen, each kid's attendance, and a stripe hint. The stripe hint counts taught classes, meaning classes saved in Review. A student page lists every check-in and marks which ones are taught. The teacher still decides when a stripe goes on the belt.

**Check-in** scans a student card for the date you pick.

- **Full-page cards** — one student per page, with the logo, name, age group, belt, stripes, and a QR code.
- **Wallet cards** — several cards per page.
- **Sign-in sheet** — one class date, every name, a small QR code, and a checkbox.

The code is `GBJJ1`, the student's id, and a short checksum. A second scan does not add them twice. The camera uses `getUserMedia` and needs `https://` or `localhost`. Photo upload still decodes cards when the camera is unavailable.

Plans, custom drills, and rep counts stay in this browser. Use **Export library** to move that planner data to another computer. Use **Download attendance backup** (admin) for the roster and class log. A browser that still has a roster from before the server shows a one-time import button.

## Libraries in this repo

QR codes are generated and read offline. Nothing is loaded from a CDN when the page runs.

- `vendor/qrcode-generator/` — [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 2.0.4 by Kazuhiko Arase, MIT. See `vendor/qrcode-generator/LICENSE`.
- `vendor/jsQR/` — [jsQR](https://github.com/cozmo/jsQR) 1.4.0 by Cosmo Wolfe, Apache-2.0. See `vendor/jsQR/LICENSE`.

You can still add your own warm-ups, base drills, techniques, and games in the library. A technique can carry a theme, a position, up to four coaching steps, a partner drill, and a safety note.
