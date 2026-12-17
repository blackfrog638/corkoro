// Dawn, high clouds and moonlight. The drawings follow the order of the
// chapters, so no category names or site-specific mappings are required.
const scenes = [
  `<path class="light" d="M46 48a18 18 0 1 1 36 0" />
    <path opacity=".65" d="M12 48h117M38 54h32m8 0h19M56 60h20m-17 5h6"/>
    <path class="wash" d="M4 40q13-3 27 3t18 5H4m128-12q-18 2-24 6T82 48h50"/>
    <path d="M4 40q13-3 27 3t18 5m83-12q-18 2-24 6T82 48"/>
    <g class="breeze"><path d="M81 17q5-1 9 3 2-5 8-6m-1 13q4-1 6 2 2-4 6-4"/></g>`,
  `<circle class="light" cx="86" cy="25" r="11"/>
    <path class="wash" d="M0 55Q17 52 33 42T51 30q3-2 6 1l17 14 21-11q4-2 7 0t34 18v9H0Z"/>
    <path d="M5 55Q17 52 33 42T51 30q3-2 6 1l17 14m-32-6 9-1 4-4 3 5 5-3M57 53l38-19q4-2 7 0t34 18"/>
    <path class="ridge" d="M0 46q19-4 40 5t48 0q27-11 48-6v17H0Z"/>
    <path d="M0 46q19-4 40 5t48 0q27-11 48-6"/>
    <path class="breeze" d="M14 27h11q4-7 10-5 4-9 13-4 4 4 12 3h6M23 32h10m51 25h26"/>`,
  `<path class="light" d="M75 9a16 16 0 1 0 14 23A17 17 0 0 1 75 9Z"/>
    <path class="spark" d="M46 19v8m-4-4h8m47-8v5m-2.5-2.5h5M31 35h.6m55-25h.6m-35 2h.6m52 18h.6"/>
    <path class="wash" d="M0 40q20-4 40 6t36 7H0m136-15q-13 0-24 6t-28 9h52"/>
    <path d="M0 40q20-4 40 6t36 7m60-15q-13 0-24 6t-28 9M10 53h118"/>
    <path opacity=".6" d="M34 58h18m6 0h41m-35 5h14"/>`,
];

export function categoryMark(index: number) {
  return `<svg aria-hidden="true" class="chapter-sky" viewBox="0 0 136 76" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round">${scenes[index % scenes.length]}</svg>`;
}
