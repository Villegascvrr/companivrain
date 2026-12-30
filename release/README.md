# How a version is made

Only for whoever publishes compani vrain. A brain of your own does not have this folder.

| | |
|---|---|
| [checklist.md](checklist.md) | What to look at before a version is public |
| [record.py](record.py) | Gets a version ready |
| [history.json](history.json) | The fingerprint of each file of the engine. With it, [`upgrade.py`](../scripts/upgrade.py) knows which files a company has changed. `record.py` writes it |
| [zones.py](zones.py) | Makes the list of time zones again |
