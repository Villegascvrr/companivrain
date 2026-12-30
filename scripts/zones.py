"""The time zone of a place, also on a computer that has no list of them. Windows has none, and Python there asks for a package.

zone("Europe/Madrid") gives the one of Python if this computer has the list, and if not one of our own, from scripts/data/zones.json. Ours
knows the rule that each place follows now, "one hour in winter, two in summer, it changes the last Sunday of March and of October",
and applies it to any date. That is right for today and for what comes, and wrong for years in which a place had another rule.
release/zones.py makes the list, and tests/test_computers.py compares both, hour by hour.
"""
import datetime
import json
import os
import re
import zoneinfo

HERE = os.path.dirname(os.path.abspath(__file__))
NAME, TIME = r"([A-Za-z]{3,}|<[^>]+>)", r"([+-]?\d+(?::\d+){0,2})"
RULE = re.compile(r"M(\d+)\.(\d)\.(\d)(?:/%s)?" % TIME)
HOUR = datetime.timedelta(hours=1)


def seconds(text):
    """'-5:30' is minus five hours and a half."""
    parts = [int(n) for n in text.lstrip("+-").split(":")] + [0, 0]
    return (-1 if text.startswith("-") else 1) * (parts[0] * 3600 + parts[1] * 60 + parts[2])


class Place(datetime.tzinfo):
    """A time zone from its rule, written as POSIX does: CET-1CEST,M3.5.0,M10.5.0/3"""

    def __init__(self, key, rule):
        self.key = key
        m = re.fullmatch(NAME + TIME + "(?:%s%s?,([^,]+),([^,]+))?" % (NAME, TIME), rule)
        self.names = [n.strip("<>") for n in (m[1], m[3] or m[1])]
        self.winter = datetime.timedelta(seconds=-seconds(m[2]))  # POSIX counts to the west
        self.summer = datetime.timedelta(seconds=-seconds(m[4])) if m[4] else self.winter + HOUR
        self.rules = [RULE.fullmatch(r).groups() for r in (m[5], m[6])] if m[3] else None

    def changes(self, year):
        """When summer time begins and ends, each one in the clock that people had until then."""
        out = []
        for month, week, day, at in self.rules:
            first = datetime.datetime(year, int(month), 1)
            days = (int(day) - first.isoweekday() % 7) % 7 + 7 * (int(week) - 1)
            while (first + datetime.timedelta(days=days)).month != int(month):  # the fifth Sunday is the last one
                days -= 7
            out.append(first + datetime.timedelta(days=days, seconds=seconds(at) if at else 7200))
        return out

    def is_summer(self, dt):
        if not self.rules:
            return False
        start, end = self.changes(dt.year)
        wall, gap = dt.replace(tzinfo=None, fold=0), self.summer - self.winter
        # The hour that does not exist belongs to the old time, or to the new one with fold. The one that comes twice, the same.
        start, end = start + (datetime.timedelta(0) if dt.fold else gap), end - (gap if dt.fold else datetime.timedelta(0))
        return start <= wall < end if start < end else not end <= wall < start

    def utcoffset(self, dt):
        return self.summer if dt is not None and self.is_summer(dt) else self.winter

    def dst(self, dt):
        return self.summer - self.winter if dt is not None and self.is_summer(dt) else datetime.timedelta(0)

    def tzname(self, dt):
        return self.names[dt is not None and self.is_summer(dt)]

    def fromutc(self, dt):
        plain = dt.replace(tzinfo=None)
        if self.rules:
            start, end = self.changes((plain + self.winter).year)
            start, end = start - self.winter, end - self.summer  # both in UTC
            summer = start <= plain < end if start < end else not end <= plain < start
            twice = not summer and datetime.timedelta(0) <= plain - end < self.summer - self.winter
            return (plain + (self.summer if summer else self.winter)).replace(tzinfo=self, fold=int(twice))
        return (plain + self.winter).replace(tzinfo=self)

    def __repr__(self):
        return "Place(%r)" % self.key

    def __reduce__(self):
        return ours, (self.key,)


def ours(name):
    with open(os.path.join(HERE, "data/zones.json"), encoding="utf-8") as f:
        rule = json.load(f).get(name)
    if not rule:
        raise ValueError("There is no time zone %r" % name)
    return Place(name, rule)


KEPT = {}


def zone(name):
    """The time zone with that name, or ValueError."""
    if name not in KEPT:
        if not isinstance(name, str) or not name:
            raise ValueError("There is no time zone %r" % (name,))
        try:
            KEPT[name] = zoneinfo.ZoneInfo(name)
        except (zoneinfo.ZoneInfoNotFoundError, ValueError, OSError):
            KEPT[name] = ours(name)
    return KEPT[name]
