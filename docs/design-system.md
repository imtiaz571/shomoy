# Shomoy UI

Use the [home preview](../frontend/assets/js/screens/public.js) to try the sheet interaction. Change the shared tokens in [app.css](../frontend/assets/css/app.css). The [dashboard](../frontend/assets/js/screens/dashboard.js) assigns a stable section name to each card so a change in order keeps its color.

## Palette

| CSS token | Light | Dark | Where to use it |
| --- | --- | --- | --- |
| `--bg-canvas` | #FAF5E8 | #151515 | Page background |
| `--bg-surface` | #FFFFFF | #1C1C1E | Forms, records and list rows |
| `--sun` | #FFDF77 | #584719 | Featured reminder and preview background |
| `--sky` | #A7C9FF | #253E64 | Medicine schedules |
| `--leaf` | #C6D592 | #39482B | Documents and review |
| `--rose` | #F8B6D9 | #60344E | Timeline and refill section |

Use text and an icon for dose status. Keep alerts and errors on the existing status tokens. The dock stays dark in both themes. Its white selection tracks the current route, and the yellow circle identifies the assistant.

## Type and layout

Use Hind Siliguri for Bangla and Plus Jakarta Sans for English. Keep Bangla letter spacing natural and allow at least 1.35 line height for workspace headings. Use tabular figures for dates and times.

Use the 4px spacing scale. Give cards 24px corners and the main reminder 32px corners. Keep long record names and actions free to wrap. At 820px and below, put the sample stack below the introduction. The dashboard switches to a single column below 760px. Reserve room for the dock and the device safe area.

## Interaction

The [Cosmos animation](https://www.cosmos.so/e/602432963) inspired the rotating clock and overlapping sheets. The [daily planner](https://www.cosmos.so/e/1457479896) informed the date strip and high-contrast dock.

| Interaction | Timing | Behavior |
| --- | --- | --- |
| Press | 130ms | Give immediate visual feedback |
| Section toggle | 300ms | Move the chevron and expand the body together |
| Tab change | 350ms | Slide the indicator to the selected route |
| Preview selection | 380ms | Bring the selected sheet forward and stagger its rows by 45ms |
| Decorative shapes | 480ms | Rise once on entry |

Keep sample data labeled. Let the reader choose when to change sheets. Use a native button for each sheet header and connect it to its list with `aria-controls`. Keep one list visible and expose its state with `aria-expanded`. Support Tab, Enter and Space. Never rotate real dose text or automatically advance a schedule.

## Android 1.2

Gradle loads [android.css](../android/android.css) after the shared stylesheet. Keep Android overrides there. The WebView supplies the reminder bridge before the app renders. The Android dashboard uses the selected member and date to count doses marked taken. Skipped doses stay in the total. An empty schedule has no ring.

| Cosmos reference | Android decision |
| --- | --- |
| [Health summary](https://www.cosmos.so/e/1783529425) | Put the fraction inside the progress ring so the count stays readable without color. |
| [Daily agenda](https://www.cosmos.so/e/1539651387) | Highlight the full day and date together. Put the scheduled time above the medicine name. |
| [Schedule and activity](https://www.cosmos.so/e/639702174) | Keep each section heading visible. Open the dose list first and surface outstanding reviews and refill alerts. |
| [Layered expenses](https://www.cosmos.so/e/1144849280) | Overlap the lower edges of the sheets. Keep their controls clear of the overlap. |
| [Health details](https://www.cosmos.so/e/581121411) | Give the assistant a pink center button and keep the other destinations labeled. |
| [Dark weekly planner](https://www.cosmos.so/e/2080403195) | Use separate day buttons on a dark canvas with a light selection. |

The [mood calendar](https://www.cosmos.so/e/463760152) and [vitamin tracker](https://www.cosmos.so/e/1169887207) also informed the comparison. A single week leaves room for the dose name, time and action on a phone.

## Checks before release

- Switch the preview from medicines to documents to timeline and back. Confirm that only the selected list appears each time.
- Repeat with reduced motion. The content should appear immediately.
- Check both languages and themes with long names, empty records and multiple doses. Scroll the last action above the dock and confirm that keyboard focus stays visible.
