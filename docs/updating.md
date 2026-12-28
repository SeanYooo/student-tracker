# Updating Launo

Launo used to be called Student Tracker. Older versions still show the old name in Obsidian. Your Guide page may also still say Student Tracker. It still works; in Settings, look for Launo Grade Tracker instead.

The new files are on the [latest release](https://github.com/SeanYooo/student-tracker/releases/latest) page.

If you installed it from **Settings → Community plugins → Browse**, choose **Check for updates** there instead of replacing files. Coming from 0.1, still follow the steps below in order.

## From 0.2

Back up your vault folder first. On each computer, open **Settings → Community plugins**, select the folder icon next to **Installed plugins**, open `student-tracker`, replace `main.js`, `manifest.json` and `styles.css` with the new ones, and restart Obsidian. Your phone gets them through your sync. A device still on 0.2 stops and asks for the update; it changes nothing. Scores and official grades stay as they are. A course with only some of its minimums may now show a calculated grade, using the ones in Settings for the rest, and that can move your average. To get the new Guide, follow step 7 of the next section.

## From 0.1

One device still running 0.1 can blank or change the grades on all of them, so back up first, then turn the old version off everywhere.
1. On the computer you use most, close Obsidian and copy your vault folder somewhere safe. Do this before you open Obsidian on any other device.
2. On **every device**, phone included, open **Settings → Community plugins** and turn the tracker off. Let them finish syncing, then close Obsidian on all of them.
3. On one computer, open the vault's `.obsidian/plugins/student-tracker` folder and replace `main.js`, `manifest.json` and `styles.css` with the new ones. To find it, open Obsidian and select the folder icon next to **Installed plugins**.
4. Restart Obsidian there, leave it off, and let it sync. Your phone gets the new version this way.
5. Restart Obsidian on your other devices and check that it shows the new version in **Settings → Community plugins**. If a computer still shows 0.1, replace the files there too. If your phone does, your sync isn't bringing plugins across; see [On your phone](../README.md#on-your-phone).
6. When every device shows the new version, turn it back on.
7. Your Guide page is still the old one. To get the new one, delete the `Guide` note, then choose **Create missing pages** in **Settings → Launo Grade Tracker**. If you wrote anything in it, copy that out first.
