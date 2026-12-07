---
cssclasses: [hq-page]
---
```tracker
header
title: Guide
```

## Getting started
1. **Settings → Student Tracker** holds your grading system, term structure, currency, language and week start. The setup that opens in a new vault asks for the important ones.
2. **Courses → New term**, then **Add course** for each class, with its grade components and weights from the syllabus.
3. Add assessments under each component. Type scores in place as they come back.
4. **Accounts → Add account** for each place your money is, and **Budget → Add category** for what you spend on.

To look around first, run **Student Tracker: Load sample data** from the command palette. **Remove sample data** moves only the sample notes to the trash.

## How grades are worked out
- **Earned so far:** points already secured. Unscored work adds nothing yet, and a blank score never counts as zero.
- **Projected:** your average on scored work, weighted by component and scaled to 100%. It assumes the rest goes the same way.
- **Official:** the grade your school records. It replaces the calculated one.
- **Cutoffs:** each course can list the minimum percentage for each grade (Edit course). Courses without their own cutoffs use the defaults in Settings. No grade is calculated where the cutoffs can't decide it; nothing is assumed.
- **Term average** (GPA, GWA, QPI or whatever you call it): grade points × units, divided by graded units. Withdrawals leave a course out entirely. Other non-grades, such as incomplete, count as units without a grade.
- **Honors** are optional. Add bands in Settings; a term with no graded units has no average and no honors.
- **Estimates** for work not yet returned live in `Academics/Grade estimates.json`. They're never copied into your notes, and they're ignored once a real score is recorded.

## Money
- **Balance:** starting balance + income + refunds − expenses + transfers in − transfers out.
- **Free to spend:** balance minus money set aside in savings goals. Money owed to you is kept apart.
- **Transfers** between your own accounts are never income or spending.
- **Balance adjustments** (a category of kind Adjustment) correct an account to match its app. They're never income, spending or budget.
- Type what your bank app shows into **App shows** on Accounts to see the gap. Don't store passwords, PINs or card numbers in this vault.
- **Bills** roll their next due date forward from the first due date and how often they repeat. **Pay** logs a normal expense.

## Dates and the calendar
- Items with a date show on the Calendar: class work, exams, bills, and to-dos from the Inbox with a due date.
- Days left and due status are worked out when a page is shown, so notes don't change just because a day passed.
- Pasting assessment rows reads dates as set in Settings; `2030-03-04` always works.

## Your data
Every record is a Markdown note with properties in `Academics/Data` and `Finance/Data`. The plugin writes calculated properties (grades, balances) and updates them when their inputs change; edit the inputs, not those. **Export all data as CSV** writes one file per table to `System/Exports`.
