---
cssclasses: [hq-page]
---
```tracker
header
title: Guide
```

## Getting started
1. Setup asks how your school grades, then for one course. Add what makes up the grade and one score, and you see where you stand.
2. On **Courses**, use **Add course** for the rest. Setup makes your current term; use **New term** when the next one starts.
3. Type scores as they come back. Work you have finished but have no score for is listed under **Waiting for a score**.
4. For money, start with **Money → Accounts → Add account**, then **Money → Budget → Add category** for what you spend on.

To look around first, run **Launo Grade Tracker: Load sample data** from the command palette. **Remove sample data** moves only the sample notes to the trash.

## How grades are worked out
- **Earned, still open, missed:** the grade bar on a course. Earned is what your scores have secured, still open is what unscored work can add, and missed can't come back. A blank score never counts as zero, and neither does one that isn't a plain number, such as `88/100`.
- **So far:** your average on scored work, weighted and scaled to 100%. It assumes the rest goes the same way, so early in a term it can move a lot.
- **Parts of the grade:** quizzes, exams and so on, each with a weight. Items in a part count equally. Under **Edit weights**, **Total items** is how many there will be in all, and **Drop lowest** leaves out the lowest scores, as your syllabus says.
- **Grade minimums:** the lowest percentage for each grade. Type the ones in your syllabus in **Edit course**. Courses without their own use the usual minimums in Settings. No grade is shown where the minimums can't decide it.
- **Official:** the grade your school records. It replaces the calculated one. When a term ends, **Enter final grades** takes them all in one form.
- **Term average** (GPA, GWA, QPI or whatever you call it): grade points × units, divided by graded units. Withdrawals leave a course out entirely.
- **Marks that aren't grades:** incomplete, pass, credit and audit already work. Add your school's own in **Settings → Other marks**.
- **Estimates** for work not yet returned live in `Academics/Grade estimates.json`. They're never copied into your notes, and they're ignored once a real score is recorded.

## Your degree
**Progress** is linked from Courses once you have two courses or a finished one. It shows your overall average and how much of your degree is done.
- Press **Edit** there to add what your degree requires and what you finished before you started tracking, from your transcript.
- A course counts in the overall average once it has an official grade, or once it or its term is completed. Without an official grade, the calculated one is used. The line under it says what it becomes if this term's grades stay as they are.
- Retaking a course? Turn on **This is a retake** in **Edit course**, which appears when another course has the same code, and say in **Edit** which attempts your school counts.
- Honors come from the numbers you add in Settings, for one term or the whole degree. They go by average alone; your school may have other rules.
- All of it is unofficial. Your registrar's record is the one that counts.

## Notes for a course
Any note that links to a course is listed on it, the ones you haven't reviewed first. Use **New note** or **Link a note**. **Mark reviewed** writes the date in the note's `reviewed` property.

## Sharing your school's setup
**Settings → Copy my school's setup** copies your grading scale, honors and term names as text. A classmate pastes it under **Use a school setup**. It never holds courses, grades or money.

## Classes and absences
- Add class times when you add a course, or later in **Edit course**. Its classes then repeat on the Calendar, in your week on Courses and under today's classes on Home, from the first to the last day of the term. Absences show on the course after that.
- **Reminders** come 10 minutes before each class while Obsidian is open. Change the time or turn them off with **Reminders and sync**, beside your week. To mute one course, use **Edit course**.
- **Breaks and holidays** go on the term: open **Edit term** on Courses and choose **Add a break**. For one day off, pick the day on the Calendar and choose **No classes this day**. To cancel one class, or when only one course meets that day, use the menu beside it and choose **No class this day**. None of these days get reminders.
- **Google or Apple Calendar:** **Reminders and sync** makes a calendar file of your classes to import there. If that calendar is also on your phone, it can remind you with Obsidian closed. Apple Calendar uses the reminders in the file; Google uses its own, so set them there. The copy doesn't follow later changes: when it's out of date, the link beside your week says so, and you replace it with a new one.
- **Mark absent** adds today to a course, and **Another date** adds any other day. The limit is the one you type; nothing is assumed about your school's rule.

## Money
- **Balance:** starting balance + income + refunds − expenses + transfers in − transfers out, plus or minus balance adjustments.
- **Not set aside:** balance minus the money in savings goals. Money owed to you is kept apart.
- **Transfers** between your own accounts are never income or spending.
- **Balance adjustments** (a category of kind Adjustment) correct an account to match its app. They're never income, spending or budget.
- **Check balance** on Accounts compares an account with what your bank or e-wallet app shows. It changes no balance. Don't store passwords, PINs or card numbers in this vault.
- **Bills** roll their next due date forward from the first due date and how often they repeat. **Mark paid** logs a normal expense. A repeating bill you missed shows as overdue until halfway to the next one, then the tracker assumes you settled it and stops counting it.
- **A day until your next allowance:** the money not set aside, minus unpaid bills due before that date, divided by the days left, counting today. Without a date there is no daily figure.
- **Budget** has its own daily figure: what is left of this month's limits, divided by the days left in the month.

## Dates and the calendar
- To type a to-do in the Inbox yourself, start a line with `- [ ]`. For a date, end it with `due` and the date, such as `due 2030-03-10`.
- Items with a date show on the Calendar: class work, exams, to-dos from the Inbox with a due date, and each bill at its next due date.
- Days left and due status are worked out when a page is shown and aren't saved. A few saved figures do move with the date, such as a bill's next due date and this month's spending.
- Pasting scores reads dates as set in Settings; `2030-03-04` always works.

## More than one device
Your grading system, terms and currency are kept in `Student Tracker settings.md`, so every device works out the same grades. You don't need to edit it. If it is deleted, can't be read, doesn't match your grades, or has its grading part edited by hand, the tracker stops updating calculated grades and balances and tells you what to do. What you type is still saved. Keep the plugin at the same version on every device.

## Your data
Every record is a Markdown note with properties in `Academics/Data` and `Finance/Data`. The plugin writes calculated properties (grades, balances) and updates them when their inputs change; edit the inputs, not those. **Export all data as CSV** writes one file per table to `System/Exports`.
