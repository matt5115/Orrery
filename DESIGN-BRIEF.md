# Orrery — Design Brief

A hand-off for the designer. There is a **working build** already (React + Tailwind,
dark theme, the Orrery visualization, SpecCard, Run Theater, Triage). Your job is to
elevate it into something people screenshot and share — not to start from a blank
canvas. Pull the repo, run `npm run dev:web`, and treat the current UI as a greybox.

---

## 1. What this is (one paragraph)

A loop is a small Markdown file that tells Claude Code to do something on a schedule —
run the tests at 6am, watch the data sync, draft a fix when something breaks — and
write the result to a file you read. Orrery is the cockpit: create loops by talking,
see them all as a live orbital map, and control them. The product belief is
**"it's just Markdown"**: nothing is hidden in a database; every action shows the file
it changed and the command it ran. Design must reinforce that honesty, never paper
over it.

## 2. Goals & non-goals

**Goals:** a fleet you can read in 2 seconds across the room · a tool people post
screenshots of · total legibility (you always see the real file/command).
**Non-goals (v1):** mobile, multi-user, hosted accounts, light-mode parity (light
ships as a competent derived theme, not a co-equal design).

## 3. Audience & brand

Solo developers, terminal-native, often in a dark room; they find this on GitHub and
the first session is the whole funnel. Brand adjectives: **calm, legible, mechanical,
a little celestial** — mission control, not dashboard SaaS. Voice: plain English,
confess the plumbing, never cute about risk (this software can run code and schedule
jobs). Wordmark: "Orrery" (a clockwork model of the solar system — which is literally
the fleet view). The current logo is a tiny orbital glyph; refine it.

## 4. The screens (what exists, what to design)

| Screen | Status in build | Your focus |
|---|---|---|
| **Fleet** (`/`) | Orrery SVG, KPI strip, departures, kill switch | The hero. Make the Orrery beautiful and the firing animation share-worthy. |
| **Loop Detail** (`/loops/:p/:n`) | SpecCard, controls, history, Earned Orbit panel | Make SpecCard a *covetable* artifact; design the promotion moment. |
| **Run Theater** (overlay) | 3-pane live stream + Stamp ending | The drama: tool chips, transcript, the Stamp landing in Triage. |
| **Triage** (`/triage`) | pinned ACTION feed, accept/reject + undo | Calm, scannable; the empty state should feel earned. |
| **Create Wizard** | not built yet (v1.5) | 5 steps; born read-only; AI-draft preview shows the generated Markdown. |
| **Onboarding** | not built yet | kernel diff-install, CLI/auth check, empty-fleet poster. |

Every screen must be designed for five data states: **empty / loading / ideal /
error / extreme** (0 loops, ~20 loops, 400 triage entries, auth expired, kill switch
on, Claude CLI missing).

## 5. The Orrery (the heart — spend your best hours here)

Mapping (already implemented; make it sing):

| Data | Visual |
|---|---|
| your machine | the star at center (goes dark + freezes when the kill switch is on) |
| project | a planet (size = loop count) |
| loop | a satellite orbiting its planet |
| **trust tier** | **orbit radius band** — read-only hugs the planet, draft-pr orbits wide |
| cadence | orbit *speed* (hourly sweeps fast, weekly drifts) |
| next run | angular position — the satellite ascends toward the **run meridian** (12 o'clock) and fires as it crosses |
| status | satellite glow: green ok / amber warn / red needs-you; disabled = grey, dashed orbit |
| ready to promote | a dashed cyan ring around the satellite |
| ACTION waiting | a pulsing red beacon flare |

**Two hero motions to storyboard frame-by-frame:**
1. **The firing** — satellite crosses the meridian → a light-beam lances to its
   planet → the planet pulses once → a stamped OK/WARN/ACTION token detaches and arcs
   into the Triage nav icon, which ticks +1. This is the README GIF.
2. **Earned Orbit promotion** — the trust ring fills → a "cleared for orbit" flare →
   the satellite widens to the next ring. Demotion is a red contraction inward.

Degradation: elegant with 2 loops (lots of negative space, poster-like), legible to
~20. Below 1024px and under `prefers-reduced-motion`, swap to **board view** (the
Departures strip + status cards) — the metaphor doesn't squeeze, so don't squeeze it.
Keep the Departures strip as the functional backstop on every layout.

## 6. Design system

The build already defines tokens in `web/src/styles/theme.css` — refine, don't
replace. Notable decisions to honor:

- **Dark-mode-first.** The glow-against-dark is the whole aesthetic; light is derived.
- **Two type families.** A UI sans (currently Inter) and a **mono** (JetBrains Mono).
  Monospace is a *content signal*: if it's mono, it's a real file, command, or log.
  Never set chrome in mono; never set file content in sans. Tabular numerals on
  anything that changes (countdowns, costs).
- **Sacred status colors** — OK green / WARN amber / ACTION red / disabled slate,
  identical on every surface including inside the Orrery. Never repurpose them.
- **Risk ramp** — read-only (cyan) → draft-local (violet) → draft-pr (orange); cool to
  warm as autonomy rises. Used by orbit rings and the TrustBadge ladder.
- **Motion:** animate causality and state change only; the Orrery is the one licensed
  ambient layer (and it pauses under reduced-motion). Springs for things with body
  (cards, satellites, the Stamp), ease-out for fades.

**Components to polish** (all exist in `web/src/components/`): StatusChip,
CadenceChip, **TrustBadge** (the orbit-ladder), **SpecCard** (the brand artifact — a
sheet that looks like a real `.md` file: filename tab, aligned key→value header rows,
dog-ear), ConfirmDialog (always shows the literal command), DeparturesStrip, KpiStrip,
and the Run Theater Stamp. **SpecCard and the Orrery are the two things people will
screenshot — give them disproportionate love.**

## 7. Accessibility

Color is never the only channel (every status has a glyph + text); 4.5:1 on text,
3:1 on chips; visible focus rings; `prefers-reduced-motion` swaps springs for fades
and freezes the Orrery; live-region announcements when a run stamps a verdict or the
inbox count changes.

## 8. Deliverables

- Figma frames for all surfaces at **1440** and **1024**, plus Fleet **board view** at
  768 — each screen × the five data states.
- Figma component library with the tokens as variables and every component above
  (variants: default / hover / active / focus / disabled / loading). SpecCard gets its
  own page.
- Icon set (~12 for v1): the status set, the Run Theater tool verbs (Read / Grep /
  Bash / Edit / Web), cadence, the risk/trust ladder, kill switch, branch, the stamp
  set. 16/20px grid, 1.5px stroke.
- Orrery asset kit: star / planet / satellite SVG masters + the glow recipes, and the
  two hero-motion storyboards.
- Launch assets: one README hero GIF (the firing animation), three marketing
  screenshots (Fleet, the Run Theater Stamp, a SpecCard close-up), an OG image
  (1200×630), and a favicon — dark and light.

## 9. The 90-second demo your design must serve

Open Orrery → the sky is alive, one satellite is climbing toward the meridian → it
crosses, beams its planet, and a green token flies into Triage → click that loop →
its spec is a beautiful file → hit **Run it once now** → the Run Theater streams tool
calls and stamps **OK** → over weeks, that loop's orbit widens as it earns trust. If
the design nails those beats, it's done.
