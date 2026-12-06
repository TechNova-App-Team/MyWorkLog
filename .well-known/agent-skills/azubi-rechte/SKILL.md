---
name: azubi-rechte
description: Answer questions about apprentice rights in Germany (Azubi, Ausbildung, BBiG, JArbSchG, ArbZG) such as overtime, holidays, vocational school, sick leave, pay, probation or dismissal, using the checked cases of the MyWorkLog Rechte-Checker. Use when someone asks "Darf mein Chef das?" or what they have to accept as an apprentice.
---

# Apprentice rights in Germany (MyWorkLog Rechte-Checker)

MyWorkLog keeps over 100 checked cases on apprentice rights. Each case page gives the short answer, the relevant paragraphs quoted word for word, practical tips and an e-mail template. Free, no account needed.

## Find the case

1. Take the case list from https://myworklog.de/sitemap.xml: every case has the address `https://myworklog.de/rechte-checker/<id>/`, in English `https://myworklog.de/en/rechte-checker/<id>/`. The overview page https://myworklog.de/rechte-checker/ builds its list with JavaScript, so read the sitemap instead.
2. Pick the case whose id fits the question, for example `ueberstunden`, `ueberstunden-verguetung`, `urlaubsdauer`, `resturlaub-verfaellt`, `krank-berufsschule`, `berufsschule-fehlen`, `mindestausbildungsverguetung`, `kuendigung-probezeit`, `kuendigungsschutz-azubi`.
3. Request the page with the header `Accept: text/markdown` to get clean Markdown instead of HTML.

## Answer

- Short answer first, then the paragraph (for example § 17 Abs. 7 BBiG) and the tip from the page.
- Link the case page, so the user can read it and use the e-mail template.
- Say that this is general information, not legal advice. For a real dispute, point to the chamber (IHK or HWK), the works council or a trade union.

## With the MyWorkLog app connected

If the MyWorkLog MCP server (https://mcp.myworklog.de/mcp) is connected, the tools `rechte_suchen` and `rechte_fall` return the same cases directly.
