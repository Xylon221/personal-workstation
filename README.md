# Personal Workstation

Private personal workstation web application (Flask + SQLite + vanilla HTML/CSS/JS + Quill 2.0.3).

## Modules
- **Desk (工作台)**: Today plan, upcoming events, attention/overdue tasks, quick note, daily summary, weather, recent & starred items, customizable drag-and-drop layout.
- **Calendar (月历)**: Month view, drag-and-drop rescheduling, daily agenda & journal markers.
- **Projects (项目)**: Project tracking with status & linked bookmarks.
- **Journal (每日记录)**: Date-based rich-text journal, structured daily review, weather snapshot, multi-device conflict resolution.
- **Notes (笔记)**: Categorized notes, folders, rich-text editor with image uploads, outline, Markdown export, trash.
- **Cloud Files (云文件)**: Private file storage, version history, Office/PDF preview worker, cached WebP image thumbnails, trash, full `.tar.gz` backup.
- **Bookmarks (网站收藏)**: Folders, dashboard pins, visit frequency, batch organize, project links, Netscape HTML import/export.

## Deploy
Run `./deploy.sh` on the server to validate syntax, sync code to `/opt/personal-workstation`, pre-compress static `.gz` assets, run DB migrations, and restart services.

## v5.11 through v6.5

- The desktop shell sizes the seven views to the window. The desk shows complete rows and opens longer lists in a separate dialog. The summary panel remains available in layout settings.
- Open a project to manage linked tasks, notes, files and bookmarks. Task completion determines the progress bar. Open the journal's monthly review to browse saved dates.
- Drag Markdown files into Notes to import common blocks. Cloud file selection supports move and trash. Deleting a folder moves its contents to its parent. Editing a readable UTF-8 TXT preview of up to 2 MiB creates a version.
- Use `?` for shortcuts or open help from Settings. The scenery and verse controls are temporary. The standalone web manifest launches the online desk without caching private files for offline use.

## Scheduled backups

Run `sudo bash deploy/install-snapshot.sh` on the server after deployment to install or update the timer and take a snapshot. Check `systemctl list-timers workstation-snapshot.timer` and `journalctl -u workstation-snapshot.service`.
The timer runs daily at 03:00 Asia/Shanghai. Each account keeps 14 daily SQLite copies and three weekly archives under `/var/backups/workstation-snapshots`. The job checks SQLite integrity and matches archived file sizes against the database. These are local copies on the same server.
The JSON export includes bookmark folders, bookmarks and project links. It accepts v1 and v2 imports, but does not carry cloud file bytes. Use a full archive when the original files and their versions are needed.

## Bookmarks in v6.6–v6.8

Switch between tiles and a compact list in the library. The more menu contains sorting, multiselect and HTML import/export. Paste an address outside a text field, or search and use the arrow keys and Enter. Folder order supports drag and drop or Alt + Up/Down. Edit a folder or site to customize its icon and color.

Project link management can hide an unpinned reference from navigation. Restoring its visibility or removing its last project makes it visible again. Trash retains links and project references until explicitly purged. JSON backup includes folder order, icon choices, active sites and their associations.

The site artwork in `static/site-marks.js` uses selected vector paths from [Simple Icons 13.21.0](https://github.com/simple-icons/simple-icons/tree/13.21.0) and locally defined symbols. The CC0 license is bundled in `static/simple-icons-LICENSE.txt`. The application does not request favicons or page titles from external services.
