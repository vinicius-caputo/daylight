# Widget UI guidelines

- Header actions take priority over the visible widget title. If they would overlap or crowd the title, hide the title text and retain the app icon and every action.
- Preserve accessible names and the press-and-hold widget selection gesture when a title is hidden. The app icon/name button still opens the widget.
- Use the shared header fit behavior in `src/widgets/useHeaderFit.ts` and the `.widget-title-text` label class for contributor widgets. Keep action buttons outside the title button.
- Adapt to the widget container dimensions rather than assuming the dashboard or screen dimensions. Keep primary actions usable in narrow and short layouts.

- Hiding the title must never hide or shrink the app icon. Keep form actions inside the viewport with a scrollable body; prefer in-flow controls for recurrence choices.
