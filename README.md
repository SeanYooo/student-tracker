# Student Tracker

Know where you stand in every course, what is due next, and what you can still spend. An [Obsidian](https://obsidian.md) plugin that keeps all of it as plain Markdown notes on your own device.

Free and open source. No account, no server, no tracking.

![Home: the term so far, what is due next, today's classes and money left](docs/screenshots/home.png)

## What it answers

- **Where do I stand?** Type scores as they come back. Each course shows your grade so far, how much of the course that is based on, and what you need on the rest for the grade you want.
- **What is due next?** Class work, exams, to-dos and bills in one list and one calendar, with what each piece is worth.
- **Am I on track to graduate the way I want?** Your overall average, credits finished, and the average you still need for honors.
- **What can I spend?** An amount per day until your next allowance, with unpaid bills taken out first.
- **What should I review?** Lecture notes you link to a course show there, unreviewed ones first.

![Courses: the whole grade as one bar, and what you need on the rest](docs/screenshots/courses.png)
![Progress: overall average, credits finished, and what honors still need](docs/screenshots/progress.png)
![Money: what you have, budgets, bills and accounts](docs/screenshots/finance.png)

## Works with your school

- GPA, the 1.00 to 5.00 GWA, percentages, QPI, or a scale you type in.
- Ready-made setups for the University of the Philippines Diliman, UK honours degrees and Germany's 1.0 to 5.0. Each shows a link to the university page it came from; other schools in the UK and Germany can differ.
- **Copy my school's setup** puts your grading scale, honors and term names in a piece of text. A classmate pastes it and is ready. It never holds courses, grades or money.
- Semesters, trimesters, quarters or your own terms. Retakes, transfer credits, incompletes, pass/fail and dropped lowest scores.

Nothing about your school is assumed. Where a grade can't be worked out from what you typed, you see a percentage and what is missing, not a guess.

## Install

You need Obsidian 1.10 or later. It's free.

### I'm new to Obsidian
1. On the [latest release](https://github.com/SeanYooo/student-tracker/releases/latest) page, under **Assets**, download `student-tracker-vault.zip` and unzip it. Keep the folder somewhere safe, because your records will live in it.
2. Open Obsidian, choose **Open folder as vault**, and pick the folder named `Student Tracker`, the one with `Home` and `Guide` inside.
3. Choose **Trust author and enable plugins**.
4. Setup opens by itself. Say how your school grades, then add one course and a score. You see where you stand right away.

Want to look first? Choose **Look around with sample data** in setup. **Remove sample data** in **Settings → Student Tracker** clears it again.

### I already have a vault
1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/SeanYooo/student-tracker/releases/latest).
2. In Obsidian, open **Settings → Community plugins**, turn community plugins on, and select the folder icon next to **Installed plugins**. A `plugins` folder opens.
3. Make a folder in it named `student-tracker` and put the three files inside.
4. Back in Obsidian, refresh the list and turn on **Student Tracker**. It asks before it adds its pages, and it never changes your own notes unless you link one to a course or mark it reviewed.

### Updating
**From 0.2:** Back up your vault folder first. On each computer, open **Settings → Community plugins**, select the folder icon next to **Installed plugins**, open `student-tracker`, replace `main.js`, `manifest.json` and `styles.css` with the new ones, and restart Obsidian. Your phone gets them through your sync. A device still on 0.2 stops and asks for the update; it changes nothing. Scores and official grades stay as they are. A course with only some of its minimums may now show a calculated grade, using the ones in Settings for the rest, and that can move your average. To get the new Guide, follow step 7 below.

**From 0.1:** follow these steps.

One device still running 0.1 can blank or change the grades on all of them, so back up first, then turn the old version off everywhere.
1. On the computer you use most, close Obsidian and copy your vault folder somewhere safe. Do this before you open Obsidian on any other device.
2. On **every device**, phone included, open **Settings → Community plugins** and turn Student Tracker off. Let them finish syncing, then close Obsidian on all of them.
3. On one computer, open the vault's `.obsidian/plugins/student-tracker` folder and replace `main.js`, `manifest.json` and `styles.css` with the new ones. To find it, open Obsidian and select the folder icon next to **Installed plugins**.
4. Restart Obsidian there, leave Student Tracker off, and let it sync. Your phone gets the new version this way.
5. Restart Obsidian on your other devices and check that Student Tracker shows the new version in **Settings → Community plugins**. If a computer still shows 0.1, replace the files there too. If your phone does, your sync isn't bringing plugins across; see [On your phone](#on-your-phone).
6. When every device shows the new version, turn Student Tracker back on.
7. Your Guide page is still the old one. To get the new one, delete the `Guide` note, then choose **Create missing pages** in **Settings → Student Tracker**. If you wrote anything in it, copy that out first.

### On your phone
Tested in Obsidian's phone view on a computer, not yet on a real phone. Please [report anything that looks wrong](https://github.com/SeanYooo/student-tracker/issues).

Set it up on a computer first, then bring the vault to your phone with the sync you use, such as Obsidian Sync or iCloud. The sync has to include the hidden `.obsidian` folder, plugins too. Then open the vault in the Obsidian app and turn on community plugins.

## Good to know

- Everything here is unofficial. Your registrar's record is the one that counts.
- Items in the same part of a grade count equally. If your syllabus weighs them differently, or adds up points instead, give each its own part.
- A course that uses its own rules, such as a required pass on the final, needs you to check it yourself.
- `Guide.md` in the vault explains how every number is worked out.

## Why I built it

I used to be a Type A student. Then, for a while, I couldn't care less. Deadlines slipped, I found out my grades when they were already final, and my allowance disappeared.

Getting back in order started with a Google Sheet: courses, grade weights, a budget, a list of what was due. It worked, until it didn't. So I rebuilt it in Obsidian, took my own data out, and made it work for schools other than mine.

## How it's built

- Plain JavaScript with no dependencies. Markdown properties are the database, and Obsidian Bases show them as tables.
- The calculations in `plugin/src/core.js` use no Obsidian code, so they are tested on their own.
- Pull requests and pushes to `main` are set up to run the tests on GitHub in two time zones, and to check that the built plugin matches its source.
- Built with Claude Code, with [Impeccable](https://github.com/pbakaus/impeccable) for the design.

```sh
npm run build   # bundle plugin/src and copy it into the vault
npm test        # every test, in two time zones
npm run check   # the built files match the source, and versions agree
```

To add your school to the ready-made list, see the top of [`plugin/src/profiles.js`](plugin/src/profiles.js). It needs a link to where your school publishes its grades.

## License
MIT © 2026 Sean Michael S. Caguiwa. See [LICENSE](LICENSE).
