---
cssclasses: [hq-page]
---
```tracker
header
title: Guide
```

## Getting started
1. Setup opens by itself in a new vault and asks for your grading system, terms and currency. Change them later in **Settings → Student Tracker**.
2. On **Courses**, use **Add course** for each class, with its grade components and weights from the syllabus. Setup makes your current term; use **New term** when the next one starts.
3. Add assessments under each component. Type scores in place as they come back.
4. **Money → Accounts → Add account** for each place your money is, and **Money → Budget → Add category** for what you spend on.

To look around first, run **Student Tracker: Load sample data** from the command palette. **Remove sample data** moves only the sample notes to the trash.

## How grades are worked out
- **Locked in, still open, lost:** the grade bar on a course. Locked in is what your scores have secured, still open is what unscored work can add, and lost can't come back. A blank score never counts as zero, and neither does one that isn't a plain number, such as `88/100`. Review lists those. Tables call locked in "Earned So Far".
- **Projected:** your average on scored work, weighted by component and scaled to 100%. It assumes the rest goes the same way.
- **Official:** the grade your school records. It replaces the calculated one.
- **Cutoffs:** each course can list the minimum percentage for each grade (Edit course). Courses without their own cutoffs use the defaults in Settings. No grade is calculated where the cutoffs can't decide it; nothing is assumed.
- **Term average** (GPA, GWA, QPI or whatever you call it): grade points × units, divided by graded units. Withdrawals leave a course out entirely. Other non-grades, such as incomplete, count as units without a grade.
- **Honors** are optional. Add bands in Settings; a term with no graded units has no average and no honors.
- **Estimates** for work not yet returned live in `Academics/Grade estimates.json`. They're never copied into your notes, and they're ignored once a real score is recorded.

## Classes and absences
- Add class times in **Edit course**. Your week then shows on Courses, and today's classes on Home, including on holidays. Absences show on the course after that.
- **Mark absent** adds today to a course, and **Another date** adds any other day. The limit is the one you type; nothing is assumed about your school's rule.

## Money
- **Balance:** starting balance + income + refunds − expenses + transfers in − transfers out, plus or minus balance adjustments.
- **Free to spend:** balance minus money set aside in savings goals. Money owed to you is kept apart.
- **Transfers** between your own accounts are never income or spending.
- **Balance adjustments** (a category of kind Adjustment) correct an account to match its app. They're never income, spending or budget.
- **Check balance** on Accounts compares an account with what your bank or e-wallet app shows. It changes no balance. Don't store passwords, PINs or card numbers in this vault.
- **Bills** roll their next due date forward from the first due date and how often they repeat. **Mark paid** logs a normal expense. A repeating bill you missed shows as overdue until halfway to the next one, then the tracker assumes you settled it and stops counting it.
- **A day until your next allowance:** free to spend, minus unpaid bills due before that date, divided by the days left, counting today. Without a date there is no daily figure.
- **Budget** has its own daily figure: what is left of this month's limits, divided by the days left in the month.

## Dates and the calendar
- To type a to-do in the Inbox yourself, start a line with `- [ ]`. For a date, end it with `due` and the date, such as `due 2030-03-10`.
- Items with a date show on the Calendar: class work, exams, to-dos from the Inbox with a due date, and each bill at its next due date.
- Days left and due status are worked out when a page is shown and aren't saved. A few saved figures do move with the date, such as a bill's next due date and this month's spending.
- Pasting assessment rows reads dates as set in Settings; `2030-03-04` always works.

## More than one device
Your grading system, terms and currency are kept in `Student Tracker settings.md`, so every device works out the same grades. You don't need to edit it. If it is deleted, can't be read, doesn't match your grades, or has its grading part edited by hand, the tracker stops updating calculated grades and balances and tells you what to do. What you type is still saved. Keep the plugin at the same version on every device.

## Your data
Every record is a Markdown note with properties in `Academics/Data` and `Finance/Data`. The plugin writes calculated properties (grades, balances) and updates them when their inputs change; edit the inputs, not those. **Export all data as CSV** writes one file per table to `System/Exports`.
