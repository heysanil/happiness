import { expect, test } from '@playwright/test';
import { api } from '../helpers/api-client';
import { BASE_URL, TEST_DONATION_ID } from '../helpers/fixtures';

test.describe('Receipt route', () => {
    test('valid donation ID returns a PDF response', async ({ request }) => {
        const response = await request.get(
            `${BASE_URL}/receipts/${TEST_DONATION_ID}`,
        );

        expect(response.status()).toBe(200);
        expect(response.headers()['content-type']).toContain('pdf');
    });

    test('invalid donation ID returns an error', async ({ request }) => {
        const response = await request.get(
            `${BASE_URL}/receipts/dn_does_not_exist`,
        );

        // Should return a non-200 status (likely 404 or 500 via handleErrors)
        expect(response.status()).not.toBe(200);
    });

    test('external donation has no receipt', async ({ request }) => {
        const stamp = Date.now();
        const { status: pageStatus, data: page } = await api.createPage({
            slug: `e2e-receipt-external-${stamp}`,
            kind: 'simple',
            name: 'E2E Receipt External Page',
            title: 'E2E Receipt External',
            status: 'published',
        });
        expect(pageStatus).toBe(201);

        const donationID = `dn_e2erx${stamp.toString(36)}`;
        const { status: donationStatus } = await api.createDonation({
            donation: {
                id: donationID,
                pageID: (page as { id: string }).id,
                source: 'external',
                amount: 100000,
                createdAt: new Date(stamp - 24 * 60 * 60 * 1000).toISOString(),
                visible: true,
            },
            donor: {
                firstName: 'External',
                lastName: 'Receipt',
                email: `e2e-ext-${stamp}@test.local`,
            },
        });
        expect(donationStatus).toBe(201);

        const response = await request.get(
            `${BASE_URL}/receipts/${donationID}`,
        );

        expect(response.status()).toBe(404);
    });
});
