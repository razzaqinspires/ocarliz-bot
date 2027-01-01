# OCARLIZ Quest Journal Visual Assets

The text-free SVG shell is composed by CanvasService into a 1600 × 900 PNG. Live QuestEngine data is drawn over the shell at runtime.

## Coordinate map

Canvas: 1600 × 900 pixels (16:9).

| Region | Anchor / bounds | Live content |
|---|---:|---|
| Header plaque | center x=800; baselines y=101, 145, 174 | Bot identity, QUEST JOURNAL, player and timezone |
| Five metric capsules | centers x=215, 520, 824, 1128, 1433; y=250–282 | Daily, weekly, achievements, work chain, community |
| Daily panel | x=42–562; y=310–810 | Three missions, elemental icons, descriptions, progress |
| Weekly panel | x=577–1079; y=310–810 | Three missions and progress |
| Achievement panel | x=1090–1594; y=310–810 | Three milestones and four-stage work chain |
| Footer plaque | center x=800; y=866 and 887 | Product identity and dashboard scope |

Mission rows are spaced 128 px apart. Progress bars use live progress/goal values from QuestEngine.

## Elemental SVG sheet

elements.svg is an eight-cell horizontal sprite sheet (768 × 96 px; each cell is 96 × 96 px).
The cells are Fire, Water, Earth, Wind, Lightning, Ice, Light, and Shadow. The Canvas renderer crops the required cell for each quest/achievement category.

## WhatsApp delivery

The .quest overview sends one combined native-flow message. The 1600 × 900 PNG is embedded in the interactive header, the live Quest Journal summary is the body, the footer identifies OCARLIZ BOT, and a single_select button opens ten dotted commands. Each section uses highlight_label, and each row has a header, description, and dotted command ID. If native-flow is rejected, the shared sender produces a readable plain-text fallback including section highlight labels, descriptions, IDs, and footer.
