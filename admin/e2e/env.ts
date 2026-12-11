/** Addresses of the e2e stack (see playwright.config.ts and e2e/stack/). */
export const ADMIN_URL = "http://localhost:3010";
export const API_URL = "http://localhost:8010/api/v1";
export const MAILPIT_URL = "http://localhost:8025/api/v1";
export const GLITCHTIP_URL = "http://localhost:8001";

/** The seeded company (backend/scripts/seed_dev.py). */
export const OWNER = { email: "admin@admin.com", password: "admin12345", name: "Claire Vasseur" };
export const COMPANY = "Demo Logistics";
export const SITE_MANAGER = "Karim Mbarga";
export const SITE_MANAGER_SITE = "Bonanjo Tower";
export const EMPLOYEE_WITH_EMAIL = { name: "Joseph Ewane", email: "joseph.ewane@example.com" };
export const TZ = "Africa/Douala";
