/** Origin of the admin dashboard, which serves the public `/terms` and `/privacy` pages. */
export const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL ?? 'http://localhost:3000').replace(/\/$/, '');
