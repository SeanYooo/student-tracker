# Student Tracker

I used to be a Type A student.

Then, for a while, I couldn't care less.

Deadlines slipped. I found out my grades when they were already final. My allowance disappeared and I couldn't tell you where it went.

Getting my life back in order started with a Google Sheet: my courses, my grade weights, a budget, a list of what was due.

It worked, until it didn't. 

So I rebuilt it with Claude, as a local Obsidian vault. 

Now every course, assignment and expense is a plain Markdown note on my own device. A small plugin I built works out my grades, my term average and what I can still spend. I designed the interface with [Impeccable](https://github.com/pbakaus/impeccable), so it feels like an app, not a spreadsheet.

Every morning it answers three questions for me:

- What's due this week?
- Where do my grades stand, and what do I need on the final?
- How much can I actually spend this month?

I took my own data out so any student can use it. It's free and open source. 

![Home: the term ruler, what is due next, today's classes and money left](docs/screenshots/home.png)

---

## What's inside
- **Grades:** components and weights from your syllabus, with scores typed in place. Locked in, projected and official grades are kept apart, and a target calculator tells you what you need on the rest.
- **Your school's system:** 4.0 GPA, the 1.00 to 5.00 GWA, percentages, QPI, or your own scale. Cutoffs are set per course, honors are optional, and terms can be semesters, trimesters, quarters or your own.
- **Your week:** class times, and absences counted against the limit you set.
- **One calendar:** dated work, exams and to-dos, and each bill's next due date, in one place.
- **Money:** what you can spend per day until your next allowance, with unpaid bills taken out first. Accounts, budgets, savings goals and one-tap repeat expenses, in any currency.
- **Yours:** plain Markdown notes, CSV export, works offline and on your phone. The phone screens were checked in Obsidian's phone view, not yet on a real phone.

![Courses: the whole grade as one bar, and what you need on the rest](docs/screenshots/courses.png)
![Calendar: a month with deadlines, an exam and a bill](docs/screenshots/calendar.png)
![Money: what is free to spend, budgets, bills and accounts](docs/screenshots/finance.png)

## Install

You need [Obsidian](https://obsidian.md) 1.10 or later. It's free.

### I'm new to Obsidian
1. On the [latest release](https://github.com/SeanYooo/student-tracker/releases/latest) page, under **Assets**, download `student-tracker-vault.zip` and unzip it. Keep the folder somewhere safe, because your records will live in it.
2. Open Obsidian, choose **Open folder as vault**, and pick the folder named `Student Tracker`, the one with `Home` and `Guide` inside.
3. Choose **Trust author and enable plugins**.
4. Setup opens by itself. Pick your grading system (if yours isn't listed, pick the closest and change it later in Settings), terms and currency, then add your first term and course.

Want to look around first? Choose **Load sample data instead** in setup. **Remove sample data** in **Settings → Student Tracker** clears it again.

### I already have a vault
1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/SeanYooo/student-tracker/releases/latest).
2. In Obsidian, open **Settings → Community plugins**, turn community plugins on, and select the folder icon next to **Installed plugins**. A `plugins` folder opens.
3. Make a folder in it named `student-tracker` and put the three files inside.
4. Back in Obsidian, refresh the list and turn on **Student Tracker**. It asks before it adds its pages, and it never changes your own notes.

### Updating from 0.1
**Update every device before you use the tracker again.** One device still running 0.1 can blank or change the grades on all of them, so back up first, then turn the old version off everywhere.
1. On the computer you use most, close Obsidian and copy your vault folder somewhere safe. Do this before you open Obsidian on any other device.
2. On **every device**, phone included, open **Settings → Community plugins** and turn Student Tracker off. Let them finish syncing, then close Obsidian on all of them.
3. On one computer, open the vault's `.obsidian/plugins/student-tracker` folder and replace `main.js`, `manifest.json` and `styles.css` with the new ones. To find it, open Obsidian and select the folder icon next to **Installed plugins**.
4. Restart Obsidian there, leave Student Tracker off, and let it sync. Your phone gets the new version this way.
5. Restart Obsidian on your other devices and check that Student Tracker says 0.2.0 in **Settings → Community plugins**. If a computer still shows 0.1, replace the files there too. If your phone does, your sync isn't bringing plugins across; see [On your phone](#on-your-phone).
6. When every device says 0.2.0, turn Student Tracker back on.
7. Your Guide page is still the old one. To get the new one, delete the `Guide` note, then choose **Create missing pages** in **Settings → Student Tracker**. If you wrote anything in it, copy that out first.

### On your phone
Tested in Obsidian's phone view on a computer, not yet on a real phone. Please [report anything that looks wrong](https://github.com/SeanYooo/student-tracker/issues).

Set it up on a computer first, then bring the vault to your phone with the sync you use, such as Obsidian Sync or iCloud. The sync has to include the hidden `.obsidian` folder, plugins too. Then open the vault in the Obsidian app and turn on community plugins.

## Settings
Everything is in **Settings → Student Tracker**. The choices are saved in a note in your vault, so all your devices share them.

| Setting | Default | What it covers |
|---|---|---|
| Grading system | Setup asks | GPA, GWA, percentage, QPI or custom: grades, points, default cutoffs, withdrawal grades, and what the average is called |
| Honors | None | Optional bands with a threshold each |
| Terms | Two semesters and a summer term | Period names, school years that span two calendar years, and how terms are named |
| Currency | Plain numbers | Any three-letter currency code |
| Language and region | System | Date and number formats |
| Week starts on | Sunday | Calendar and date picker |
| Pasted dates | Month/day/year | How pasted assessment rows read dates |
| Submission types | In person, Online | Choices for how work is handed in |

No grade cutoffs are filled in for you, because every school and course is different. Add them from each syllabus. `Guide.md` in the vault explains how every number is worked out.

## How it's built
- **Built with:** Claude (Claude Code), with [Impeccable](https://github.com/pbakaus/impeccable) for the design.
- **Stack:** a dependency-free Obsidian plugin in plain JavaScript, Obsidian Bases for tables, and Markdown properties for every record. There's no server, no account and no tracking.
- **Tested:** the calculations in `plugin/src/core.js` use no Obsidian APIs and are unit-tested with Node.

```sh
sh plugin/build.sh             # bundle plugin/src into main.js and copy it into the vault
node plugin/test/test_core.js  # calculation tests, one section per grading system
node plugin/test/smoke.js      # draws every page, empty and with sample data
node plugin/test/test_shared.js  # settings on two devices: grades are never blanked
node plugin/test/test_money.js   # money per day, bills and repeat expenses
node plugin/test/test_pages.js   # typed text, scores, filters, forms and page order
```

## 📄 License
MIT © 2026 Sean Michael S. Caguiwa. See [LICENSE](LICENSE).
