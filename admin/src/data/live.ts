/** "Today" for every screen. The screens still work on a day-of-month number inside this month. */
const NOW = new Date();
export const DEMO_TODAY = NOW.getDate();
export const DEMO_YEAR = NOW.getFullYear();
export const DEMO_MONTH = NOW.getMonth(); // zero-based
