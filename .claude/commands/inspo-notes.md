# /inspo-notes — Annotate a details.so board

**Usage:** `/inspo-notes <board>`
**Example:** `/inspo-notes portfolio inspo`

---

You are proposing notes for every item on the named board. Follow every step in order.

## Step 1 — Read the board
Retrieve the board named in the command argument using the `details` MCP. Read every item on it.

## Step 2 — Inspect each item
For each item on the board:
1. Look at it through the MCP (read its full detail: title, category, screenshots, Vault if present).
2. Consider where it could be used in this portfolio specifically — which section, component, or interaction it maps to.

## Step 3 — Propose notes
For each item, write one line in this format:

> **[Site name]:** [what to take] → [where it goes in our site]

Example:
> **Ponder:** step number swaps on pinned scroll → Faxtract pipeline section

Group them under the board name as a header. Output all proposed notes in a single list.

## Step 4 — Stop
Do not write anything back to details.so. Do not edit any file.

Show Dhruv the full list and wait. He will add the notes to details.so himself.
