# Reading the map

How to read the pages flowdelta draws: the words, the shapes, the colours and the controls. The same viewer shows a single flow, a before/after diff and the whole-application page.

## The words

| Term | Meaning | Example |
| --- | --- | --- |
| **Application** | The project; the root of the whole-application page. | Shop |
| **Actor** | Who starts a flow. Chosen by the project in the config (`actors`). Several actors on one flow give one flow for each. | Customer, Admin, System |
| **Feature** | A named set of flows about one business capability. A flow belongs to exactly one feature. | Checkout |
| **Flow** | One entry-point event followed to its outcomes. It is a tree: where it branches, each exit is drawn. | Place an order |
| **Trigger** | The event that starts a flow: a tap, a route (opening a screen), a server action, a schedule, a link, a command, a database rule. Shown in the header and the side panel as "Starts when". | tap "Place order" |
| **Step** | One functional unit of a flow: a function that does one job, with its own reason to change. Helpers inside it are not drawn. | `calculateTaxes` |
| **Branch** | Where a flow can go two ways. Drawn as curves from a step, each with a label on the line. | "nothing chosen", "ok" |
| **Outcome** | An end of a flow: what the person sees or what is stored. Either **done** (ok) or **error**. | "Order placed", "Say the card was declined" |
| **Portal** | A step that continues in another flow, so flows stay short and nothing is drawn twice. Click it to see the link. The steps drawn under a portal are how the *calling* flow carries on once the other flow has answered (for example an error message or a done), not steps of the other flow. On the whole-application page its side panel has an **Open** link that jumps to the other flow; there the other flow's panel has **◂ Back to** the portal you came from (it chains if you jump again), and **Called from**, a list of every portal that continues in that flow, each one clickable. | "goes to flow: Show a receipt" |
| **Layer** | Where a step runs. The project lists its layers in the config (`layers`). | ui, client, auth, business, api, db |
| **Touches** | The data entities a flow reads or changes (config `entities`). Shown in the header. | Order, Payment |
| **Test reach** | Whether a test runs the step's code. Known only when coverage data was given to the extractor; hand-mapped steps do not have it. | |

The hierarchy, from the top: application › actor › feature › flow › step. A single-flow page starts at the flow's trigger; the whole-application page starts at the application.

## The shapes

| Shape | What it is |
| --- | --- |
| Dark rounded pill with a ▶ | The flow's **start** (the entry point). On the whole-application page the dark pill is the application. |
| White rounded pill | An **actor**, **feature** or **flow** (a ▶ marks a flow you can open). |
| Rectangle with a coloured bar on the left | A **step**. The bar's colour is its layer. |
| Green pill with a ✓ | An outcome that succeeded (**done**). |
| Red pill with a ✗ | An outcome that failed (**error**). |
| Teal hexagon with an arrow | A **portal**: this step continues in another flow. |
| Circle at the end of a node | A **⊖** button collapses what is below the node; a number is how many nodes are hidden, click to expand. |
| Chip under the label | The layer name (steps), or `start`, `done`, `error`, `goes to flow`, `flow`, `feature`, `actor`. |

Curves join a node to what follows it. A label on a curve is the condition for taking that branch.

## The colours

**Layers** (the bar on a step, and its chip). The colours are fixed by the tool and are the same on every page and in every project; a layer name outside these six is drawn grey.

| Layer | Colour | Typical meaning |
| --- | --- | --- |
| ui | green | A screen, sheet or form |
| client | purple | Logic that runs on the device before anything is sent |
| auth | orange | Signing in and permission checks |
| business | blue | A business rule |
| api | gold | A call to a server |
| db | slate grey | A database rule or query |

**Outcomes and portals:** green fill = done, red fill = error, teal = portal, dark = start.

**Tests** (only on steps that carry coverage data):

| Mark | Meaning |
| --- | --- |
| A dashed red outline just outside the node, and the words "no test" | No test runs this step. Only gaps are marked. |
| "tested" in grey, no outline | A test reaches the step. |
| Nothing | Not known (for example a hand-mapped step). |

**Selection:** a blue outline is the selected step. The route from the start to it, and the steps that come next, are drawn in blue.

**Changes** (diff pages only):

| Colour | Symbol | Meaning |
| --- | --- | --- |
| Green | ＋ | added |
| Red | − | removed (a ghost in the before pane) |
| Amber | ✎ | the step's own code changed |
| Blue | ↔ | moved or re-ordered |
| Purple | • | ancestor: something below this step changed |
| Pale yellow area | | the changed area: a cluster of connected changed steps |

## The pages

- **A map page** (`<name>.map.html`): the flows of one map file; pick a flow from the list at the top.
- **The whole-application page** (the config's `overviewPage`): every flow of every map, grouped as application › actor › feature › flow. Flows start closed; click one to open all its steps. A "goes to flow" step has a link to its target flow in the side panel.
- **A diff page** (`diff.html`, written by `diff.mjs`): before on top, after below, the same layout so a node sits in the same place in both. The footer lists the changes; the Map / Diff buttons switch between the plain flow and the comparison.

## The controls

- **Click** a node to select it. The side panel appears with what it does, where it runs, the code behind it, its tests, where the flow goes next and, in a diff, the line diff. **Esc** or **✕** closes the panel; with nothing selected the map uses the full width.
- **⊖ / number button** on a node collapses or expands what is below it. **Expand all** and **Collapse all** in the header do it for the whole view.
- **Following a portal** (whole-application page): click a portal and use **Open** in the side panel, or **right-click** it and choose **Go to flow**. While you have followed one, a teal **◂ Back to <portal>** button stays in the top bar (so it is there even with the side panel closed); the key **B**, the same line in the target flow's side panel, or **◂ Back** in any right-click menu all return to that exact step, and it chains across several jumps. A flow that portals point to lists **Called from**, each caller clickable. **Show flows** clears the trail.
- **Arrow keys** move along the flow: → to the first next step, ← back, ↑ ↓ between siblings. **j** and **k** jump between changes in a diff.
- **Zoom**: **−** and **+** (30% to 250%); the percentage button fits the map to the width, shift-click returns to 100%. Keys `+`, `-`, `0`; ctrl or cmd plus the wheel, or a trackpad pinch, zooms around the pointer. A plain wheel scrolls.
- **Right-click** a node on the whole-application page and choose **Show flow from here** (or use the link in the side panel) to make that node the start of the view. The header shows the way down, for example `App › Admin › Checkout`; each part is a link back to that level, and **Show entire view** returns to everything. **Show flows** opens the tree down to the flows.
- **Coverage** (whole-application and diff pages): the report of what the flows cover. On the whole-application page it follows the chosen start node: for an actor, feature or flow it lists the files those flows touch and the functions in them no step covers. On a diff page it compares before and after.

## Coverage in one paragraph

A file is "in a flow" when some step points into it. The report lists the files in scope that no flow points at, the functions inside mapped files that no step covers, and the files the project chose to ignore, each with its reason. It does not say whether a covered file has a flow for every handler in it. Details: [Coverage gaps in the README](../README.md#coverage-gaps).
