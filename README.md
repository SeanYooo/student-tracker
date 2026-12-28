# Student Tracker

**Know your grade in every course, and what you need on the work that's left.**

Grades, deadlines and allowance in one place, as plain notes on your own device. A free plugin for [Obsidian](https://obsidian.md), a free notes app.

[![Tests](https://github.com/SeanYooo/student-tracker/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/SeanYooo/student-tracker/actions/workflows/test.yml)
[![Latest release](https://img.shields.io/github/v/release/SeanYooo/student-tracker)](https://github.com/SeanYooo/student-tracker/releases/latest)
[![License: MIT](https://img.shields.io/github/license/SeanYooo/student-tracker)](LICENSE)

![Demo: choose a grading system, add a course from one line of its syllabus, type a midterm score, see the grade and what an A- would take, then deadlines and degree progress in week 9](docs/demo.gif)

<sub>Recorded in the app with a made-up semester. The second half jumps ahead to week 9.</sub>

**[Install it](#install)** · [See the limits](#limits) · [How it's built](#how-its-built)

## What you get

### Where you stand, and what the grade you want would take

Copy the grading line from your syllabus, such as `Quizzes 20, Midterm 30, Finals 50`, and type scores as they come back. One bar shows what you've earned, what's still open and what's gone. Pick a grade to aim for and it tells you the average you need on the rest, or that it's already secured or out of reach.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/courses-dark.png">
  <img src="docs/screenshots/courses.png" alt="Courses: B+ so far from 45% of the grade, with the average needed on what is left">
</picture>

### What's due, and how much it matters

Class work, exams, to-dos and bills in one list. Add your term dates and Home also shows the whole term on one line. The taller the bar, the more of your grade it's worth, so a heavy week shows up before you're in it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/home-dark.png">
  <img src="docs/screenshots/home.png" alt="Home: the term as a timeline, what is due next, today's classes and money left per day">
</picture>

### Whether you're on track for your degree

Your overall average, credits finished, and the average you still need for each honors level you set up.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/progress-dark.png">
  <img src="docs/screenshots/progress.png" alt="Progress: a 3.58 overall GPA, 29 of 120 credits finished, and the average needed for each honors level">
</picture>

**Also in there:** how much you can spend per day until your next allowance, with unpaid bills taken out first, and lecture notes on each course, unreviewed ones first.

<details>
<summary>See Money, Calendar and the phone view</summary>

![Money: what is left per day, budgets, bills, accounts and a savings goal](docs/screenshots/finance.png)
![Calendar: a month of class work, exams and bills](docs/screenshots/calendar.png)
![Home, Courses and Progress in Obsidian's phone view](docs/screenshots/phone.png)

</details>

## What makes it different

- **It doesn't guess.** If your scores and your school's rules aren't enough to work out a grade, you see a percentage and what's missing. Grade minimums that contradict each other are refused.
- **It fits more than one kind of school.** GPA, the 1.00 to 5.00 GWA, QPI, percentages or your own scale. Setups for the University of the Philippines Diliman, UK honours degrees and Germany are built in, each with its source.
- **One classmate sets it up, the rest paste it.** A school setup is a piece of text with the scale, honors and term names. It never holds courses, grades or money.
- **Your records stay yours.** Every course, score and expense is a Markdown note you can open without the plugin. No account, no server, no tracking.

## Install

You need Obsidian 1.10 or later. Setup is two steps: how your school grades, then one course.

### I'm new to Obsidian
1. On the [latest release](https://github.com/SeanYooo/student-tracker/releases/latest) page, under **Assets**, download `student-tracker-vault.zip` and unzip it. Keep the folder somewhere safe, because your records will live in it.
2. Open Obsidian, choose **Open folder as vault**, and pick the folder named `Student Tracker`, the one with `Home` and `Guide` inside.
3. Choose **Trust author and enable plugins**.
4. Setup opens by itself. Say how your school grades, then add one course and a score. You see where you stand right away.

Want to look first? Choose **Look around with sample data** in setup. **Remove sample data** in **Settings → Student Tracker** clears it again.

### I already have a vault
In Obsidian, open **Settings → Community plugins → Browse**, search for **Student Tracker**, then install and turn it on. It asks before it adds its pages, and it never changes your own notes unless you link one to a course or mark it reviewed.

If it isn't in the list, install it by hand:
1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/SeanYooo/student-tracker/releases/latest).
2. In Obsidian, open **Settings → Community plugins**, turn community plugins on, and select the folder icon next to **Installed plugins**. A `plugins` folder opens.
3. Make a folder in it named `student-tracker` and put the three files inside.
4. Back in Obsidian, refresh the list and turn on **Student Tracker**.

### On your phone
Set it up on a computer first, then bring the vault to your phone with the sync you use, such as Obsidian Sync or iCloud. The sync has to include the hidden `.obsidian` folder, plugins too. Then open the vault in the Obsidian app and turn on community plugins.

### Updating
Back up your vault, then update every device before you use the tracker again. [Steps for 0.2 and 0.1](docs/updating.md).

## Privacy

- **No network use.** The plugin never connects to the internet. There is no account, payment, ads or tracking.
- **It works inside your vault only.** It adds its pages, such as `Home` and `Guide`, once you agree. Records are notes in `Academics` and `Finance`, shared settings are in `Student Tracker settings.md`, and exports and saved school setups go in `System/Exports`. It reads the properties and links of your other notes to list the ones that belong to a course.
- **This device also remembers** the last working settings, in the plugin's own data file, and small choices such as the course you last viewed.
- **Deleted records go to the trash** you chose in Obsidian's settings.
- If you use the Full Calendar Remastered plugin, its events are read so they can be shown. They are never changed.

## Limits

- It's unofficial. Your registrar's record is the one that counts.
- Items in the same part of a grade count equally. If your syllabus weighs them differently, or adds up points instead, give each its own part.
- Letter grades and targets need your course's grade minimums. Until you add them, you see a percentage.
- It doesn't know a course's special rules, such as a required pass on the final.
- The UK and German setups each follow one university's published scale. Others can differ.
- It's tested in Obsidian's phone view on a computer, not yet on a real phone. Please [report anything that looks wrong](https://github.com/SeanYooo/student-tracker/issues).

The [Guide](vault/Guide.md) explains how every number is worked out.

## Why I built it

I used to be a Type A student. Then, for a while, I couldn't care less. Deadlines slipped, I found out my grades when they were already final, and my allowance disappeared.

Getting back in order started with a Google Sheet: courses, grade weights, a budget, a list of what was due. It worked, until it didn't. So I rebuilt it in Obsidian, took my own data out, and made it work for schools other than mine.

## How it's built

- **No dependencies.** Plain JavaScript, with Markdown properties as the database and Obsidian Bases as the tables.
- **Calculations kept apart.** [`plugin/src/core.js`](plugin/src/core.js) uses no Obsidian code, so grades and money are tested on their own.
- **More than 950 checks, each run in two time zones.** GitHub runs them on every pull request and every push to `main`, and checks that the built plugin matches its source.
- **Careful with your notes.** Copies a sync labels as conflicts are left out of your totals and listed for you to sort out, pasted setups are checked before they're used, and a setup that fails halfway takes back the notes it made.
- Built with Claude Code, with [Impeccable](https://github.com/pbakaus/impeccable) for the design.

```sh
npm test        # every test, in two time zones
npm run build   # bundle plugin/src and copy it into the vault
npm run check   # the built files match the source, and versions agree
```

What changed in each version is in the [changelog](CHANGELOG.md). To add your school to the built-in setups, see the top of [`plugin/src/profiles.js`](plugin/src/profiles.js). It needs a link to where your school publishes its grades.

## License
MIT © 2026 Sean Michael S. Caguiwa. See [LICENSE](LICENSE).
