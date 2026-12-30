# Before a version is public

For whoever publishes it. The first part is done once, on GitHub, before the repository is public and before anybody is told about it. A script cannot see these switches, so somebody looks.

## Once, on GitHub

- [ ] **Private reports of a problem.** Settings, Advanced Security, Private vulnerability reporting, Enable. Then open Security in a window where you are not signed in as an owner, and see that "Report a vulnerability" is there. [SECURITY.md](../SECURITY.md) sends people to it.
- [ ] **Protect main.** Settings, Rules, Rulesets, New branch ruleset, for the default branch: Restrict deletions, Block force pushes, and Require a pull request before merging. Whoever can change main changes the page that holds the tokens of everybody who uses our address.
- [ ] **Protect the versions.** New tag ruleset, for `v*`: Restrict updates and Restrict deletions.
- [ ] **Two-step sign-in** for each account that can write here. Take away the write access of whoever does not need it.
- [ ] **Verify the domain.** In the settings of the account (not of the repository), Pages, Add a domain, and the TXT record that it gives. If not, somebody else can take the address when it points to nobody.
- [ ] **Pages.** In the settings of the repository: Source, GitHub Actions. The custom domain, and Enforce HTTPS.
- [ ] **Actions.** Settings, Actions, General: Read repository contents as the permission of the workflows, and approval for whoever contributes for the first time. If the switch to require actions by their whole hash is there, turn it on.

## Each version

- [ ] `VERSION` and the top of `CHANGELOG.md` say the same number.
- [ ] `python3 -m unittest discover -s tests`, `python3 scripts/validate.py`, `python3 scripts/schema.py --check`, and in `web`, `npm ci`, `npm audit`, `npm test` and `npm run build`.
- [ ] The numbers of `python3 tests/attacks/test_attacks.py page` are the ones of [SECURITY.md](../SECURITY.md). A test compares them.
- [ ] **The actions in `.github/workflows`.** Each one goes by the hash of a version, with the version next to it. To change one, read the hash from its own repository, `git ls-remote --tags https://github.com/actions/checkout`, and never from another page.
- [ ] `python3 release/record.py`, last, and commit what it writes.
- [ ] The tag `v` and the number. The workflow `engine` has to be green on Linux, macOS and Windows.
