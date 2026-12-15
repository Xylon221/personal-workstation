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
