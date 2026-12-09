import * as fs from 'node:fs';
import * as path from 'node:path';
import { expect, test } from '@playwright/test';
import { api } from '../helpers/api-client';
import { loginAsDonor } from '../helpers/auth';
import { TEST_DONOR_EMAIL, TEST_DONOR_FIRST } from '../helpers/fixtures';

const AUTH_STATE = path.join(__dirname, '..', '.dashboard-auth-state.json');

test.describe('Portal dashboard', () => {
    test.describe('authenticated', () => {
        // loginAsDonor can retry OTP extraction multiple times if SMTP is slow
        test.setTimeout(120_000);

        test.beforeEach(async ({ page, context }) => {
            // Try to reuse a previously saved auth session to avoid
            // repeated OTP emails that exhaust the SMTP connection.
            if (fs.existsSync(AUTH_STATE)) {
                const cookies = JSON.parse(
                    fs.readFileSync(AUTH_STATE, 'utf-8'),
                );
                await context.addCookies(cookies);
                await page.goto('/portal/dashboard');
                // Verify the session is still valid (not redirected to /portal)
                const url = page.url();
                if (url.includes('/portal/dashboard')) {
                    return;
                }
                // Session expired — fall through to full login
            }

            await loginAsDonor(page, TEST_DONOR_EMAIL);

            // Save the auth cookies for subsequent tests
            const cookies = await context.cookies();
            fs.writeFileSync(AUTH_STATE, JSON.stringify(cookies));
        });

        test('shows welcome message with donor first name', async ({
            page,
        }) => {
            await expect(
                page.getByRole('heading', {
                    name: new RegExp(`Welcome back,?\\s*${TEST_DONOR_FIRST}`),
                }),
            ).toBeVisible();
        });

        test('donation history section is visible', async ({ page }) => {
            await expect(
                page.getByRole('heading', { name: 'Donation History' }),
            ).toBeVisible();
        });

        test('donation table shows seeded donation with correct amount', async ({
            page,
        }) => {
            // The seeded donation is $50.00
            const table = page.locator('table');
            await expect(table).toBeVisible();

            // Check column headers
            await expect(page.getByText('Campaign')).toBeVisible();
            await expect(page.getByText('Amount')).toBeVisible();
            await expect(page.getByText('Date')).toBeVisible();
            await expect(page.getByText('Receipt')).toBeVisible();

            // The seeded donation amount is 5000 cents = $50.00
            await expect(table.getByText('$50.00')).toBeVisible();
        });

        test('sign out button redirects to /portal', async ({ page }) => {
            const signOutButton = page.getByRole('button', {
                name: /sign out/i,
            });
            await expect(signOutButton).toBeVisible();

            await signOutButton.click();

            await page.waitForURL('**/portal', { timeout: 15_000 });
            // Ensure we are on /portal and NOT /portal/dashboard
            expect(page.url()).toMatch(/\/portal\/?$/);
        });
    });

    test.describe('receipt button by donation source', () => {
        test.setTimeout(120_000);

        test('external donation row has no receipt button', async ({
            page,
        }) => {
            const stamp = Date.now();
            const email = `e2e-ext-${stamp}@test.local`;
            const donor = {
                firstName: 'Receipt',
                lastName: 'Source',
                email,
            };

            const { status: pageStatus, data: pageData } = await api.createPage(
                {
                    slug: `e2e-dashboard-source-${stamp}`,
                    kind: 'simple',
                    name: 'E2E Dashboard Source Page',
                    title: 'E2E Dashboard Source',
                    status: 'published',
                },
            );
            expect(pageStatus).toBe(201);
            const pageID = (pageData as { id: string }).id;

            const external = await api.createDonation({
                donation: {
                    id: `dn_e2edx${stamp.toString(36)}`,
                    pageID,
                    source: 'external',
                    amount: 30000,
                    createdAt: new Date(
                        stamp - 24 * 60 * 60 * 1000,
                    ).toISOString(),
                    visible: true,
                },
                donor,
            });
            expect(external.status).toBe(201);

            const stripeShaped = await api.createDonation({
                donation: {
                    pageID,
                    amount: 12500,
                    visible: true,
                    externalTransactionProvider: 'stripe',
                    externalTransactionID: `pi_e2e${stamp}`,
                },
                donor,
            });
            expect(stripeShaped.status).toBe(201);

            await loginAsDonor(page, email);

            const rows = page.locator('table tbody tr');
            const externalRow = rows.filter({ hasText: '$300.00' });
            const stripeRow = rows.filter({ hasText: '$125.00' });

            await expect(externalRow).toHaveCount(1);
            await expect(stripeRow).toHaveCount(1);
            await expect(externalRow.getByText('Download receipt')).toHaveCount(
                0,
            );
            await expect(stripeRow.getByText('Download receipt')).toHaveCount(
                1,
            );
        });
    });

    test.describe('unauthenticated', () => {
        test('accessing /portal/dashboard redirects to /portal', async ({
            browser,
        }) => {
            // Use a fresh context without any login state
            const context = await browser.newContext();
            const page = await context.newPage();

            await page.goto('/portal/dashboard');

            // The server-side check redirects unauthenticated users to /portal
            await page.waitForURL('**/portal', { timeout: 15_000 });
            expect(page.url()).toMatch(/\/portal\/?$/);

            await context.close();
        });
    });
});
