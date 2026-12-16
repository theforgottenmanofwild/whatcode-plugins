# Listing a plugin

Open a pull request that adds your repository's address, `https://github.com/owner/name`, on a new line at the end of the newest file in `urls/` (the highest number).

Nothing else may be changed: the Guard check fails otherwise. To change or remove a listing, open an issue.

A new file is started automatically when the newest one holds `maxFileEntries` addresses (see `config.json`).
