# Mobile action and motion override

## Action hierarchy

Below 768 px, the inbox uses the bottom tabs and one floating **Import** action. The empty inbox directs users to that action. Each post has one action row with **Review**, **Note**, **Compare** and an accessible overflow button. The overflow sheet handles copy, opening a source, recording a local issue note and confirmed removal. A long press opens the same sheet.

The inspector puts **Save review** in its bottom bar with Back, Compare and overflow. A disposition and note are staged and saved together. If another tab saves a change to a field in the draft, the inspector retains the draft and asks before overwriting the saved value. Drafts stay in the open tab as the reviewer switches posts. Close or reload the browser after saving to keep the review in local storage. Desktop keeps its existing autosave workflow.

Compare provides Back, Swap, Clear and **Compare** in the mobile bar. Swap is available for two saved posts. Tap Compare to show the staged result. Export puts scope, Back and **Download CSV** in its bar, with XLSX as the alternate format. Core mobile controls have 44 px touch targets and 8 px action spacing.

## Motion and gestures

Motion uses opacity and transforms. The first seven rendered cards can enter with 40 ms staggering on initial display and filter changes. Virtual scrolling remains separate. Supported browsers share the post identity between the card and inspector. The bottom tab highlight moves with the selected route.

A right swipe marks an unreviewed post reviewed. A left swipe opens post actions. Either direction requires 25% of the card width or a deliberate flick. Swipe never removes posts. Sheets close through their labelled controls or a downward drag from the handle. Score bars reveal once per post in a page session. Success feedback clears after 3.5 seconds, and actionable errors remain visible where they occur.

Motion follows the operating system’s reduced-motion preference. Haptics use the browser's vibration capability where available. Mouse and keyboard users can use the same actions without gestures.
