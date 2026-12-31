# Changelog

## 0.5.1

Fixes only. Your notes and settings work as they did in 0.5.0, and no grade or average is calculated or rounded differently.

### Fixed
- **Syllabus lines with nothing between the parts.** Pasting several lines, or "Quizzes 20% Midterm 30% Finals 50%", made one wrong part. Each is now its own part. Without percent signs, put a comma or a new line between them unless they add up to 100.
- **Add course keeps the grading line you typed.** Saving before leaving the field, or with a line it couldn't read, used to drop it without a word.
- **Changes from another device are kept.** Saving a form you had open could put back an old score, grade or amount. Only what you changed is saved now.
- **Absences:** removing two dates quickly removes both, and your own words in the list stay.
- **A score without "out of" keeps waiting** in its course until you add it, and no longer makes that part look finished.
- The score you still need on one item no longer shows 0.1 too much when it comes out exact, such as 60.1 for 60.
- **Add expense before you have an account** opens Add account first, then carries on.
- **New term suggests the right school year** from January to June.
- **On phones with Obsidian 1.16,** a class reminder no longer holds back the messages after it, such as Undo.
- **If the system trash refuses a note,** Launo says so instead of calling it deleted, and scores stay in their part.
- A task, bill or course whose name starts with a dot, such as ".NET", no longer disappears.
- Amounts typed into a note as "1,000" counted as zero without a word. They now show under Needs a look.
- Names that are only a number, such as a bill called 365, no longer break a page when typed into a note by hand.
- To-dos show when the Inbox note has Windows line endings.
- In the week the clocks go back, things due in exactly 7 days are listed.
- Screen readers say the name of every switch in a form and every field in the grade scale. On Windows, shortcuts say Ctrl.

## 0.5.0

Launo has a new look, and your classes now have a calendar and reminders. Your existing notes and settings don't change.

### Added
- **Classes on the Calendar.** Give a course its class times and every class shows on the Calendar until the term ends. **Hide classes** takes them off the month.
- **Reminders 10 minutes before each class,** while Obsidian is open. Choose 5, 15 or 30 minutes instead, turn them off, or mute just one course.
- **Google and Apple Calendar.** **Reminders and sync**, beside your week, makes a calendar file with repeating classes. Apple Calendar keeps the reminders in it; Google uses its own.
- **Breaks and holidays.** Add a semester break or a holiday to a term, and its classes and reminders stop for those days. For a sudden suspension, open the day on the Calendar and choose **No classes this day**. To cancel one class, or when only one course meets that day, choose **No class this day** in its menu.
- The course form asks for the term's first and last day when they're missing.

### Changed
- **Each main page opens with one tinted panel** that holds what you came to find out: the term so far, what you can spend, where a course stands.
- **Colours now mean one thing each.** Plum (cream in dark themes) is what you press, what you have chosen and how full a budget or progress bar is. Orange is where you are now: this page, this week, today. Red still means something is wrong, such as overdue, over budget or failing.
- The main tabs have icons, and links to another page end in an arrow. Underlined text does something where you are.
- A grade that isn't official yet has the wavy line from the logo under it.
- Ticking something off fills the box and strikes the line through at once.
- Quick add has an Add button instead of an arrow.

### Fixed
- On a phone, the course grade sits at the top of its panel, and the minimums on the grade bar no longer overlap.
- Work waiting for a score lines up with the lists around it.
- **Grades and terms:** a course with minimums from another grading scale can be saved again. Add task no longer accepts a score without "out of", which never counted. The average you still need is rounded to the safe side, so reaching it is always enough. When a term ends, the next planned term leads instead of the last one of the year. A term can't end before it starts, and an official grade over 100% is questioned first.
- **Money:** paying a bill early counts right away, and an expense without an amount no longer marks a bill paid. Renamed accounts and categories show their new name everywhere, search included. Accounts without a kind are counted. A savings goal can't be left below zero by editing or deleting a deposit. CSV exports use the names your accounts, categories and courses have now.
- **Nothing typed is lost:** a click outside a form you've started no longer closes it, and if a save fails your text stays. Two notes whose names differ only in capitals no longer clash.
- **Forms:** the cursor goes to the field that needs attention, the message clears when you change it, and screen readers hear each field's name.
- On a break, Home and Courses show when classes start again.
- Putting setup off and adding an account no longer leaves Money blank, or picks a grading system for you.
- Replacing a grade scale you typed asks first. Two filtered CSV exports on one day are kept as two files.
- Open course in a task's menu opens the right course from any term. Unscored work from earlier terms has its own list on Tasks.

## 0.4.0

**Student Tracker is now called Launo.** In Obsidian it's listed as Launo Grade Tracker. Your notes, settings and plugin page stay where they are, and the settings note is still named `Student Tracker settings.md`.

### Added
- **School setups for Ateneo and UST (undergraduate),** next to UP Diliman. Pick your school in setup, or later in Settings. Each links to its handbook and says what to check, and you can change anything it fills in.

## 0.3.2

Nothing you see or use has changed.

### Changed
- Obsidian can now check that a release was built from this code.
- Styles use fewer rules that force their way over your theme.

## 0.3.1

Your notes and settings work as they did in 0.3.0.

### Fixed
- In a separate Obsidian window, an estimated score could close while you were still in it.
- Exporting to CSV twice on one day replaces the first file in a single safe step.

### Changed
- Releases are built and checked on GitHub, each with a record of the commit it came from.

## 0.3.0

**Update every device before you use the tracker again.** The settings note has a new version. A device still on 0.2 stops and asks for the update instead of changing anything.

### Added
- **Setup takes two steps and ends with where you stand.** Say how your school grades, then add one course from one line of its syllabus, such as "Quizzes 20, Midterm 30, Finals 50". Money sets itself up when you add your first account.
- **School setups.** Copy your grading scale, honors and term names as text for a classmate. Three are built in: UP Diliman, UK honours degrees, and Germany's 1.0 to 5.0, each with its source.
- **Your degree, on Progress:** overall average, units finished, the average each honors line still needs, and every term. Counts transfer units and retakes the way you say your school does.
- **Notes on each course.** Notes that link to a course are listed on it, the ones not reviewed first.
- **Total items and Drop lowest** for each part of a grade.
- **Final grades for a whole term** in one form.
- **Other marks,** such as INC, P or a conditional grade, with what each one means.
- Finished work can be hidden on the calendar.

### Grades that were wrong
- A course with only some of its minimums showed no grade even when Settings had the rest. It now uses those, so such a course may show a calculated grade and move your average.
- Part of a grade counted as finished once every item added so far was scored. Say how many items there will be, and the rest stays open.
- Minimums out of order, or for a grade not on your scale, gave a wrong grade without a word. They are now refused, and ones already in your notes show under Needs a look.
- An official grade that is not on your scale left the average without notice. It is now named.
- Weights typed as "30%", weights over 100% and units that can't be read now show under Needs a look.

### Also fixed
- Impossible dates, such as February 30, moved to the next month.
- Some repeating bills could freeze Obsidian in time zones with summer time.
- A transaction with a type the tracker doesn't know changed your balance. It is now left out and shown under Needs a look.
- On a phone, task rows had no menu, and today's classes came after everything due.

### Changed
- **Plainer words.** Cutoffs are now minimums, components are parts of the grade, locked in is earned, and projected is so far. The names in your notes are the same.
- **Money opens with what needs you.** Bills sit beside the amount you can spend, late ones first, with **Mark paid** next to those due. Below, budgets take one line each and show the ones closest to their limit.
- **Adding a transaction is quicker.** Amount and description come first. A description you have used before fills in its category and account, and Enter moves to whatever is still missing. A message names the field that needs you, and a saved transaction can be undone.
- **Categories and accounts open their transactions.** Transactions can also be filtered by category, and search takes several words, amounts and dates.
- **Budget limits are edited in place.** Press a limit, type, and Enter moves to the next one. Categories without a limit have their own list.
- **Work waiting for a score comes first.** Each course opens its scores with the ones you are waiting on, Tasks lists them above later work, and Home links straight to them.
- **New graded work asks which part it counts in**, so nothing is left out of the grade by accident.
- **Grades say what they rest on.** A grade says how much of the course it is based on, and a course without all its minimums shows its percentage and names the missing one.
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
