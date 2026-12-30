# The tests of the engine

```bash
python3 tests/all.py                                       # all of them, some minutes
python3 -m unittest discover -s tests -p "test_team.py"    # one file
```

Nothing to install. They make real git repositories in a temporary folder and never touch yours.

| | |
|---|---|
| [`test_brain.py`](test_brain.py) | The whole way: save, merge, the CRM, the hooks. Most of the others take their helpers from it |
| [`test_many.py`](test_many.py) [`test_team.py`](test_team.py) [`test_edges.py`](test_edges.py) | Several people at once, what reaches each one, and the strange moments |
| [`test_ways.py`](test_ways.py) [`test_proposals.py`](test_proposals.py) | A way of working that changes, and what an agent proposes |
| [`test_market.py`](test_market.py) [`test_gtm.py`](test_gtm.py) [`test_contact.py`](test_contact.py) | Who to sell to, the way to market and the path of a contact |
| [`test_writing.py`](test_writing.py) [`test_operations.py`](test_operations.py) | The checks of a message, campaigns, routines and money |
| [`test_recordings.py`](test_recordings.py) [`test_receipts.py`](test_receipts.py) [`test_pages.py`](test_pages.py) [`test_import.py`](test_import.py) | Calls, receipts, pages and old chats |
| [`test_engine.py`](test_engine.py) | What it notices by itself: what people say, a day with a backlog, a long session and what each save changed |
| [`test_safe.py`](test_safe.py) [`test_permissions.py`](test_permissions.py) [`attacks/`](attacks) | What needs a yes, and the attacks of [SECURITY.md](../SECURITY.md) |
| [`test_settings.py`](test_settings.py) [`test_upgrade.py`](test_upgrade.py) | The settings, and a new version on top of a brain in use |
| [`test_tools.py`](test_tools.py) [`test_mcp.py`](test_mcp.py) [`test_elsewhere.py`](test_elsewhere.py) | The optional tools, the CRM for other programs, and the other three agents |
| [`test_computers.py`](test_computers.py) [`test_odd.py`](test_odd.py) [`test_speed.py`](test_speed.py) | Windows, macOS and Excel, strange data, and how long a person waits |
| [`test_skills.py`](test_skills.py) | The scripts that the selling skills use |
| [`test_docs.py`](test_docs.py) [`test_words.py`](test_words.py) | That the documents tell the truth, and that no word of an older example is left |
| [`all.py`](all.py) | Runs all the files at once, one in each core of the computer |
| `skills/` | A question with a trap for each skill, and what a good answer has. Only in the repository of compani vrain, not in a brain |

The `.json` files here are the cases that these tests and the ones of the app share, so that both give the same answer. The tests of the app are in `web/tests`.
