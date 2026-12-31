# Launo

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/SeanYooo/student-tracker/HEAD/docs/brand/launo-logo-dark.png">
  <img src="https://raw.githubusercontent.com/SeanYooo/student-tracker/HEAD/docs/brand/launo-logo-light.png" alt="Launo logo: an L whose foot is a wave" width="300">
</picture>

**What do you need on the finals to get that uno? Type in your scores and see.**

Launo keeps your grades, deadlines and allowance in one place, inside [Obsidian](https://obsidian.md), a free notes app. It was made by a Filipino student, so it knows GWA, QPI, units and pesos. Studying somewhere else? GPA, percentages and custom scales work too.

It's free, it works offline, and your records are plain notes on your own device.

<sub>Launo is laude plus uno. It used to be called Student Tracker, and your notes and settings carry over.</sub>

**[Add it to Obsidian](https://community.obsidian.md/plugins/student-tracker)** · [Find your school](#does-it-work-for-my-school) · [New to Obsidian? Start here](#im-new-to-obsidian) · [What it can't do](#limits)

![Demo: pick a school, add a course from one line of its syllabus, type a midterm score, see the grade and what a 1.50 would take, then deadlines, the class calendar and degree progress in week 9](docs/demo.gif)

<sub>Recorded in the app with a made-up semester. The last part jumps ahead to week 9 in a fuller sample.</sub>

## What it answers

### "What do I need on the rest?"

Copy the grading line from your syllabus, such as `Quizzes 20, Midterm 30, Finals 50`, and type scores as they come back. One bar shows what you've earned, what's still open and what's gone.

Then pick a grade to aim for. In the course below, a 1.50 takes an average of 93% on what's left. If the grade is already secured or out of reach, it tells you that too.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/SeanYooo/student-tracker/HEAD/docs/screenshots/courses-dark.png">
  <img src="https://raw.githubusercontent.com/SeanYooo/student-tracker/HEAD/docs/screenshots/courses.png" alt="Courses: 1.75 so far from 45% of the grade, with the average needed on what is left to reach 1.50">
</picture>

### "What should I work on first?"

Class work, exams, to-dos and bills are in one list, each graded item with how much of your grade it's worth. Add your term dates and Home also shows the whole term on one line. The taller the bar, the more it counts, so you see a heavy week before you're in it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/SeanYooo/student-tracker/HEAD/docs/screenshots/home-dark.png">
  <img src="https://raw.githubusercontent.com/SeanYooo/student-tracker/HEAD/docs/screenshots/home.png" alt="Home: the term as a timeline, what is due next, today's classes and money left per day">
</picture>

### "Abot pa ba ang Latin honors?"

See your overall average, the units you've finished, and the average you still need for cum laude, magna or summa. You enter the cutoffs, since each school sets its own.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/SeanYooo/student-tracker/HEAD/docs/screenshots/progress-dark.png">
  <img src="https://raw.githubusercontent.com/SeanYooo/student-tracker/HEAD/docs/screenshots/progress.png" alt="Progress: a 1.57 overall GWA, 29 of 140 units finished, and the average needed for cum laude and magna cum laude">
</picture>

### "Kasya pa ba ang allowance ko?"

Set your next allowance date and Money shows what you can spend per day until then, with unpaid bills and savings already taken out. Once you've logged a jeepney fare or lunch twice, one tap logs it again. Budgets, accounts and savings goals are there too.

![Money: what is left per day, budgets, bills, accounts and a savings goal](docs/screenshots/finance.png)

<details>
<summary>See the calendar and the phone view</summary>

![Calendar: a month of classes, class work, exams and bills](docs/screenshots/calendar.png)
![Home, Courses and Progress in Obsidian's phone view](docs/screenshots/phone.png)

</details>

It also lists the lecture notes for each course, unreviewed ones first.

Add a course's class times once and its classes repeat on the calendar, with a reminder 10 minutes before each one while Obsidian is open. Semester breaks and holidays are skipped once you add them. You can also make a calendar file to import into Google or Apple Calendar.

## Does it work for my school?

If your school grades from 1.00 to 5.00, by QPI, by GPA or in percentages, yes.

**UP Diliman, Ateneo and UST (undergraduate) are built in.** In setup, choose **Find or paste a school setup** and pick your school. Each one links to its source and says what to check.

- **UP Diliman and Ateneo:** add each course's grade minimums from its syllabus.
- **Ateneo:** a W counts as 0. Type it as the official grade and don't set the course to Withdrawn, which leaves it out of your QPI.
- **UST:** the usual minimums are filled in. If you get an FA, WP or WF, check how it counts and add it in Settings.
- **La Salle:** not built in yet. Choose **QPI**, which has the same points from 4.0 to 0.0. When you add your first course, select the settings icon beside **Current term** and choose **Three terms**. In Settings, rename the average to GPA and the grades to 4.0, 3.5, 3.0 and so on. Add each course's grade minimums from its syllabus.

These are shortcuts. You can change anything they fill in, or set up any other school by hand. For pesos, set the currency to `PHP` in Settings.

Rules change, so check yours against your own handbook. Set it up once and your whole block can use it: **Copy my school's setup** in Settings turns the scale, honors and term names into text that classmates paste. It never holds courses, grades or money.

Launo isn't affiliated with any of these schools.

## Why I built it

I used to be a Type A student. Then, for a while, I couldn't care less. Deadlines slipped, I found out my grades when they were already final, and my allowance disappeared.

Getting back in order started with a Google Sheet: courses, grade weights, a budget, a list of what was due. It worked, until it didn't. So I rebuilt it in Obsidian, took my own data out, and made it work for schools other than mine.

## What makes it different

- **It doesn't guess.** If your scores and your school's rules aren't enough to work out a grade, you see a percentage and what's missing. Grade minimums that contradict each other are refused.
- **It fits more than one kind of school.** GWA, QPI, GPA, percentages or your own scale. Setups for UP Diliman, Ateneo, UST, UK honours degrees and Germany are built in, each with its source.
- **Your records stay yours.** Every course, score and expense is a Markdown note you can open without the plugin. No account, no server, no tracking.

## Install

You need Obsidian 1.10 or later. Setup is two steps: how your school grades, then one course.

Not sure yet? Choose **Look around with sample data** in setup. When you're done, **Settings → Launo Grade Tracker → Remove sample data** clears it.

### I already use Obsidian
1. Open the [plugin page](https://community.obsidian.md/plugins/student-tracker) and choose **Add to Obsidian**. You can also search for **Launo Grade Tracker** in **Settings → Community plugins → Browse**.
2. Install it and turn it on.

It asks before it adds its pages, and it never changes your own notes unless you link one to a course or mark it reviewed.

<details>
<summary>Install it by hand instead</summary>

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/SeanYooo/student-tracker/releases/latest).
2. In Obsidian, open **Settings → Community plugins**, turn community plugins on, and select the folder icon next to **Installed plugins**. A `plugins` folder opens.
3. Make a folder in it named `student-tracker` and put the three files inside.
4. Back in Obsidian, refresh the list and turn on **Launo Grade Tracker**.

</details>

### I'm new to Obsidian
1. Install [Obsidian](https://obsidian.md/download).
2. On the [latest release](https://github.com/SeanYooo/student-tracker/releases/latest) page, under **Assets**, download `student-tracker-vault.zip` and unzip it. Keep the folder somewhere safe, because your records will live in it.
3. Open Obsidian, choose **Open folder as vault** (a vault is just the folder Obsidian keeps your notes in), and pick the folder named `Launo`, the one with `Home` and `Guide` inside.
4. Choose **Trust author and enable plugins**.
5. Setup opens by itself. Say how your school grades, then add one course and a score. You see where you stand right away.

### On your phone
Set it up on a computer first, then bring the vault to your phone with the sync you use, such as Obsidian Sync or iCloud. The sync has to include the hidden `.obsidian` folder, plugins too. Then open the vault in the Obsidian app and turn on community plugins.

### Updating
Back up your vault, then update every device before you use the tracker again. [Steps for 0.2 and 0.1](docs/updating.md).

## Privacy

- **No network use.** The plugin never connects to the internet. There is no account, payment, ads or tracking. Obsidian's plugin page may list `calendar.google.com` and network calls: the first is a link that opens in your browser only when you press it, and the second is an unfinished Google Calendar sync that is switched off and can't run.
- **Class reminders are made on your device.** A calendar file for Apple Calendar, Google or Outlook is saved in `System/Exports` only when you ask for it.
- **It works inside your vault only.** It adds its pages, such as `Home` and `Guide`, once you agree. Records are notes in `Academics` and `Finance`, score estimates are in `Academics/Grade estimates.json`, shared settings are in `Student Tracker settings.md`, and exports and saved school setups go in `System/Exports`. It reads the properties and links of your other notes to list the ones that belong to a course.
- **This device also remembers** the last working settings, in the plugin's own data file, and small choices such as the course you last viewed.
- **Deleted records go to the trash** you chose in Obsidian's settings.
- If you use the Full Calendar Remastered plugin, its events are read so they can be shown. They are never changed.

## Limits

- It's unofficial. Your registrar's record is the one that counts.
- Items in the same part of a grade count equally. If your syllabus weighs them differently, or adds up points instead, give each its own part.
- Letter grades and targets need your course's grade minimums. Until you add them, you see a percentage. If your school grades in percentages, the only target is your pass mark, once you set one.
- It doesn't know a course's special rules, such as a required pass on the final.
- The UK and German setups each follow one university's published scale. Others can differ.
- It's tested in Obsidian's phone view on a computer, not yet on a real phone. The calendar file hasn't been tried in every calendar app either, so check your classes after importing. Please [report anything that looks wrong](https://github.com/SeanYooo/student-tracker/issues).

The [Guide](vault/Guide.md) explains how every number is worked out.

## How it's built

[![Tests](https://github.com/SeanYooo/student-tracker/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/SeanYooo/student-tracker/actions/workflows/test.yml)
[![Latest release](https://img.shields.io/github/v/release/SeanYooo/student-tracker)](https://github.com/SeanYooo/student-tracker/releases/latest)
[![License: MIT](https://img.shields.io/github/license/SeanYooo/student-tracker)](LICENSE)

- **No dependencies.** Plain JavaScript, with Markdown properties as the database and Obsidian Bases as the tables.
- **Calculations kept apart.** [`plugin/src/core.js`](plugin/src/core.js) uses no Obsidian code, so grades and money are tested on their own.
- **More than 1,100 checks, each run in two time zones.** GitHub runs them on every pull request and every push to `main`, and checks that the built plugin matches its source.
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
