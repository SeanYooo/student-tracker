# Student Tracker

I used to be a Type A student.

Then, for a while, I couldn't care less.

Deadlines slipped. I found out my grades when they were already final. My allowance disappeared and I couldn't tell you where it went.

Getting my life back in order started with a Google Sheet: my courses, my grade weights, a budget, a list of what was due.

It worked, until it didn't. 📉

So I rebuilt it with Claude, as a local Obsidian vault. 🛠️

Now every course, assignment and expense is a plain Markdown note on my own device. A small plugin I built works out my grades, my term average and what I can still spend. I designed the interface with [Impeccable](https://github.com/pbakaus/impeccable), so it feels like an app, not a spreadsheet.

Every morning it answers three questions for me:

✅ What's due this week?\
✅ Where do my grades stand, and what do I need on the final?\
✅ How much can I actually spend this month?

I took my own data out so any student can use it. It's free and open source. 👇

<!-- ![Home: this week's deadlines, term average and money left to spend](docs/screenshots/home.png) -->

---

## 🎓 What's inside
- **Grades:** components and weights from your syllabus, with scores typed in place. Earned, projected and official grades are kept apart, and a target calculator tells you what you need on the rest.
- **Your school's system:** 4.0 GPA, the 1.00 to 5.00 GWA, percentages, QPI, or your own scale. Cutoffs are set per course, honors are optional, and terms can be semesters, trimesters, quarters or your own.
- **One calendar:** every deadline, exam, bill and to-do in one place.
- **Money:** accounts, a budget per category, savings goals and recurring bills, in any currency. Transfers between your own accounts never count as spending.
- **Yours:** plain Markdown notes, CSV export, works offline and on your phone.

<!-- ![Courses: grading table, assessments and target grade](docs/screenshots/courses.png) -->
<!-- ![Calendar: a month with deadlines, an exam and a bill](docs/screenshots/calendar.png) -->
<!-- ![Finance: free to spend, budget bars and recent activity](docs/screenshots/finance.png) -->

## 🚀 Try it in 2 minutes
1. Download this repo and open the `vault` folder in [Obsidian](https://obsidian.md) (1.10 or later) with **Open folder as vault**.
2. Choose **Trust author and enable plugins**.
3. Setup opens on its own: pick your grading system, terms and currency, then add your first course.

Want to look around first? Choose **Load sample data** in setup. **Remove sample data** clears it again.

## ⚙️ Settings
Everything lives in **Settings → Student Tracker**:

| Setting | Default | What it covers |
|---|---|---|
| Grading system | GPA, 4.0 scale | GPA, GWA, percentage, QPI or custom: grades, points, default cutoffs, withdrawal grades, and what the average is called |
| Honors | None | Optional bands with a threshold each |
| Terms | Two semesters and a summer term | Period names, school years that span two calendar years, and how terms are named |
| Currency | Plain numbers | Any three-letter currency code |
| Language and region | System | Date and number formats |
| Week starts on | Sunday | Calendar and date picker |
| Pasted dates | Month/day/year | How pasted assessment rows read dates |
| Submission types | In person, Online | Choices for how work is handed in |

No grade cutoffs are filled in for you, because every school and course is different. Add them from each syllabus. `Guide.md` in the vault explains how every number is worked out.

## 🧰 How it's built
- **Built with:** Claude (Claude Code), with [Impeccable](https://github.com/pbakaus/impeccable) for the design.
- **Stack:** a dependency-free Obsidian plugin in plain JavaScript, Obsidian Bases for tables, and Markdown properties for every record. There's no server, no account and no tracking.
- **Tested:** the calculations in `plugin/src/core.js` use no Obsidian APIs and are unit-tested with Node.

```sh
sh plugin/build.sh             # bundle plugin/src into main.js and copy it into the vault
node plugin/test/test_core.js  # calculation tests, one section per grading system
node plugin/test/smoke.js      # draws every page, empty and with sample data
```

## 📄 License
MIT © 2026 Sean Michael S. Caguiwa. See [LICENSE](LICENSE).
