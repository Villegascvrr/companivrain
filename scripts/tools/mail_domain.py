"""Look at whether the emails of a domain can be trusted by whoever gets them: SPF, DKIM and DMARC.

  mail_domain.py yourcompany.com                      what is published today and what is missing
  mail_domain.py yourcompany.com --selector mail2027  with the name of its DKIM key, when it is not one of the usual ones

It only reads public records of the domain, by the public service of Google for that. It changes nothing: whoever runs your
domain adds what is missing. What each thing is, in playbooks/cold-email.md. It exits with 1 if something has to be corrected.
"""
import argparse
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

SERVICE = "https://dns.google/resolve?"
# The names that the usual mail services give to their key. There is no way to ask a domain for the list.
SELECTORS = ("google", "selector1", "selector2", "default", "k1", "k2", "k3", "s1", "s2", "mail", "dkim", "zoho", "zmail", "protonmail", "fm1", "titan1", "ionos", "s1-ionos", "mandrill", "resend")
KIND = {"TXT": 16, "MX": 15, "A": 1}


def ask(name, kind):
    """The records of that kind, or [] when there are none."""
    with urllib.request.urlopen(SERVICE + urllib.parse.urlencode({"name": name, "type": kind}), timeout=10) as r:
        found = json.load(r)
    if found.get("Status") not in (0, 3):  # 3 is that the name does not exist
        raise OSError("the answer for %s was an error" % name)
    text = [a["data"] for a in found.get("Answer", []) if a.get("type") == KIND[kind]]
    return ["".join(re.findall(r'"([^"]*)"', t)) or t for t in text] if kind == "TXT" else text


def look(domain, selectors=SELECTORS, ask=ask):
    """[(good, what, text)]: True is right, None is worth a look and False has to be corrected."""
    out = []
    mx = [m for m in ask(domain, "MX") if not re.fullmatch(r"0 \.?", m)]
    out.append((True, "Receives email", "by %s" % mx[0].split()[-1].rstrip(".")) if mx else (False, "Receives email", "it does not. Nobody could answer, and a sender that cannot be answered looks like spam."))

    spf = [t for t in ask(domain, "TXT") if re.match(r"v=spf1(\s|$)", t, re.I)]
    if not spf:
        out.append((False, "SPF", "there is none. Whoever runs your email gives you the line to publish."))
    elif len(spf) > 1:
        out.append((False, "SPF", "there are %d, and with more than one none of them counts. Join them in one." % len(spf)))
    elif re.search(r"(^|\s)\+?all\b", spf[0]):
        out.append((False, "SPF", "it ends in +all, which lets anybody send in your name. It should end in ~all or -all."))
    elif not re.search(r"[~-]all\b|redirect=", spf[0]):
        out.append((None, "SPF", "it does not say what to do with the rest. It usually ends in ~all or -all."))
    else:
        out.append((True, "SPF", spf[0]))

    keys = [s for s in selectors if any(re.search(r"\bp=[A-Za-z0-9+/]", t) for t in ask("%s._domainkey.%s" % (s, domain), "TXT"))]
    out.append((True, "DKIM", "with the key %s" % ", ".join(keys)) if keys else
               (None, "DKIM", "none with the usual names. Open an email that you sent, look at its original, and search for s= in the line DKIM-Signature. Then ask again with --selector."))

    dmarc = [t for t in ask("_dmarc." + domain, "TXT") if t.lower().startswith("v=dmarc1")]
    policy = re.search(r";\s*p\s*=\s*(\w+)", dmarc[0], re.I) if len(dmarc) == 1 else None
    if not policy:
        out.append((False, "DMARC", "there is none that can be read. To start, publish at _dmarc.%s this text: v=DMARC1; p=none; rua=mailto:<a mailbox of yours>" % domain))
    elif policy[1].lower() == "none":
        out.append((None if "rua=" not in dmarc[0].lower() else True, "DMARC", "p=none, it only watches%s Fine to start. When the reports are clean, p=quarantine." % ("." if "rua=" in dmarc[0].lower() else ", and it sends the reports to nobody. Add rua=mailto:<a mailbox of yours>.")))
    else:
        out.append((True, "DMARC", "p=%s" % policy[1].lower()))
    return out


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("domain")
    a.add_argument("--selector", action="append", default=[])
    a = a.parse_args()
    domain = re.sub(r"^.*@|^https?://(www\.)?|/.*$", "", a.domain.strip().lower())
    if not re.fullmatch(r"([a-z0-9_-]+\.)+[a-z][a-z0-9-]+", domain):
        sys.exit("%r is not a domain. They look like yourcompany.com" % a.domain)
    try:
        found = look(domain, (*a.selector, *SELECTORS))
    except (urllib.error.URLError, OSError, ValueError) as e:
        sys.exit("It could not be looked up, so nothing is known. %s\nIf this computer only reaches some sites, it needs dns.google." % e)
    for good, what, text in found:
        print("%-8s %-15s %s" % ({True: "OK", None: "LOOK", False: "CORRECT"}[good], what, text))
    sys.exit(any(good is False for good, _, _ in found))


if __name__ == "__main__":
    main()
