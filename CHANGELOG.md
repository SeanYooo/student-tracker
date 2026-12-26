# Changelog

## Unreleased

### Changed
- **Money opens with what needs you.** Bills sit beside the amount you can spend, late ones first, with **Mark paid** next to those due. Below, budgets take one line each and show the ones closest to their limit.
- **Adding a transaction is quicker.** Amount and description come first. A description you have used before fills in its category and account, and Enter moves to whatever is still missing. A message names the field that needs you, and a saved transaction can be undone.
- **Categories and accounts open their transactions.** Transactions can also be filtered by category, and search takes several words, amounts and dates.
- **Budget limits are edited in place.** Press a limit, type, and Enter moves to the next one. Categories without a limit have their own list.
- **Scores to enter come first.** Each course opens its scores with the ones you are waiting on, Tasks lists them above later work, and Home links straight to them.
- **A new assessment asks for its component**, so nothing is filed under the wrong one or left out of the grade by accident.
- **Grades say what they rest on.** The term average is marked projected until everything is scored, and a course without all its cutoffs shows its percentage and names the missing one.
- On a phone, the Money menu is one row that scrolls, and each course shows how many scores it is waiting for.
- Entering a first score also ticks the work as done.

### Fixed
- **An estimate could end up in a real score.** Typing an estimate and pressing Enter could leave its number in the score above, where the next click saved it. If you used estimates before this version, check your scores.
- **A number typed after Enter could be added to the old one.** Entering scores one after another could turn 8 into 812. The old number is now replaced. If you type scores in a row, check for ones above their total.
- A refund now lowers spending in the monthly totals on Transactions, as it already did on Overview.
- Over budget and near limit go by this month, also while you look at an earlier one.
- A payment settles a bill only when its description is the bill's name, alone or followed by something else, and its category doesn't contradict it. "Phonebook" no longer pays "Phone", and "Apple Music" no longer pays "Apple" when both are bills.
- Reports count months with nothing in them, and leave this month and later ones out of the averages.
- You can't take more out of a savings goal than it holds.
- Changing a transaction's type no longer saves a goal, account or category picked for the old type.
- If a value can't be saved, it stays in its field so you can try again. Something that isn't a valid limit goes back to the stored one, and a score that can't be read says why.

### Good to know
- A transaction counts as soon as it is written down, whatever its date. Money now says so when some are dated later.

## 0.2.0

**Coming from 0.1? Update every device before you use the tracker again.** Follow the update steps in the README. Version 0.1 keeps its grading settings on each device, so an old copy on a second device can still blank or change stored grades. Version 0.2 checks that the settings match your grades first, and stops if they don't.

### New
- **Shared settings.** Your grading system, terms and currency now live in one note, `Student Tracker settings.md`, so every device works out the same grades. If the note is missing, can't be read, doesn't match your grades, or had its grading part edited by hand, the tracker stops updating calculated grades and balances and tells you what to do. What you type is still saved, and your stored grades stay as they are.
- **Works in a vault you already have.** Install the plugin and it offers to create its pages. It never changes or replaces a note of yours, even one with the same name.
- **Money per day.** Set the date of your next allowance to see what you can spend each day, with unpaid bills taken out first.
- **Class times.** Add them to a course to see your week on Courses and today's classes on Home.
- **Absences.** Mark one with a tap and count them against the limit you set for each course.
- **Repeat an expense.** Log one you often make with one tap, and undo it if you slip.
- **To-dos.** Add and tick them on Tasks.

### Changed
- A new look for every page, on desktop and phone, in light and dark.
- Five main menu items: Home, Courses, Calendar, Tasks and Money, with the Guide beside them on a computer.
- Home opens with what is due next and a term ruler, where taller bars are worth more of your grade.
- Each course shows its whole grade as one bar: points locked in, points still open and points lost.
- Tasks is one list by date. On Calendar, pick a day to see its work, bills and classes.
- Setup asks for your grading system instead of assuming GPA, and for the dates your classes start and end.

### Fixed
- A projected percentage exactly on a cutoff now earns that grade. Before, rounding could give the grade below, so a grade may go up after you update.
- A score that isn't a plain number, such as `88/100`, is left out and listed in Review. Before, it counted as zero.
- Renaming a course keeps its components and assessments, whatever you answer when Obsidian asks about links.
- A course no longer says "60% scored" when only part of that component has scores.
- A task with a date that can't be read no longer stops the calculations.
- A repeating bill you missed is marked overdue and taken out of your money per day until halfway to its next due date. After that the tracker assumes you settled it.
- Sync copies with "conflicted copy" or "sync-conflict" in the name are no longer counted as second records.

### Your notes
Nothing in your notes is renamed or removed. New properties are optional: `class_times`, `absences` and `absence_limit` on courses, and `next_allowance` and `allowance_every` in `Finance/Data/Dashboard.md`.

### Known limits
- Phone screens were checked in Obsidian's phone view on a computer, not on a real phone.
- Every item in a component counts equally. Grading by total points, dropping the lowest score, and component grades above 100% aren't supported yet.
- Sync copies named only with a number, such as `Lunch (2)`, still count as records.
- The class week doesn't know about holidays.
- Updating doesn't replace the tracker pages already in your vault, so the Guide stays the 0.1 version until you replace it. The README says how.

## 0.1.0
First version.
