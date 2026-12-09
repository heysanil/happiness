import { expect, test } from '@playwright/test';
import { api } from '../helpers/api-client';
import {
    ANON_DONATION_ID,
    ANON_DONOR_EMAIL,
    ANON_DONOR_FIRST,
    BASE_URL,
    SIMPLE_PAGE_ID,
    TEST_DONATION_ID,
    TEST_DONOR_EMAIL,
} from '../helpers/fixtures';

type DonationRow = {
    id: string;
    amount: number;
    donor?: {
        firstName: string | null;
        lastName: string | null;
        company: string | null;
        email: string | null;
        phone: string | null;
        anonymous: boolean;
    };
    page?: { id: string };
};

const findByID = (rows: unknown, id: string): DonationRow | undefined =>
    (rows as DonationRow[]).find((d) => d.id === id);

test.describe('Donations API', () => {
    test('GET /v1/donations with auth — returns array', async () => {
        const { status, data } = await api.listDonations();

        expect(status).toBe(200);
        expect(Array.isArray(data)).toBe(true);
    });

    test('GET /v1/donations without auth — returns 401', async () => {
        const res = await fetch(`${BASE_URL}/v1/donations`);

        expect(res.status).toBe(401);
        const body = await res.json();
        expect(body.status).toBe(401);
        expect(body.message).toBe('Unauthorized');
    });

    test('POST /v1/donations — create donation', async () => {
        const { status, data } = await api.createDonation({
            donation: {
                pageID: SIMPLE_PAGE_ID,
                amount: 5000,
                visible: true,
                message: 'API test',
            },
            donor: {
                firstName: 'API',
                lastName: 'Test',
                email: 'api-test@test.local',
            },
        });

        expect(status).toBe(201);
        expect(data).toBeTruthy();
        expect((data as Record<string, unknown>).source).toBe('stripe');
    });

    test('GET /v1/donations/{id} — get seeded donation by ID', async () => {
        const { status, data } = await api.getDonation(TEST_DONATION_ID);
        const donation = data as Record<string, unknown>;

        expect(status).toBe(200);
        expect(donation.amount).toBe(5000);
        expect(donation.source).toBe('stripe');
    });

    test('GET /v1/donations?page={pageID} — filter by page', async () => {
        const { status, data } = await api.listDonations({
            page: SIMPLE_PAGE_ID,
        });

        expect(status).toBe(200);
        expect(Array.isArray(data)).toBe(true);
        expect((data as unknown[]).length).toBeGreaterThan(0);
    });

    test('POST /v1/donations/create-intent — one-time donation', async () => {
        const { status, data } = await api.createIntent({
            amount: 2500,
            frequency: 'One-time',
            coverFees: false,
            anonymous: false,
            projectName: 'Test',
            pageID: SIMPLE_PAGE_ID,
            tipPercent: 0,
            email: 'intent-test@test.local',
            donorName: 'Intent Test',
        });
        const result = data as Record<string, unknown>;

        expect(status).toBe(200);
        expect(result.clientSecret).toBeTruthy();
        expect(result.donationID).toBeTruthy();
    });

    test('POST /v1/donations/create-intent — monthly donation', async () => {
        const { status, data } = await api.createIntent({
            amount: 2500,
            frequency: 'Monthly',
            coverFees: false,
            anonymous: false,
            projectName: 'Test',
            pageID: SIMPLE_PAGE_ID,
            tipPercent: 0,
            email: 'intent-monthly@test.local',
            donorName: 'Intent Monthly',
        });
        const result = data as Record<string, unknown>;

        expect(status).toBe(200);
        expect(result.clientSecret).toBeTruthy();
        expect(result.donationID).toBeTruthy();
    });

    test('GET /v1/donations?include=donor&redactAnonymous=true — redacts anonymous PII, keeps non-anonymous', async () => {
        const { status, data } = await api.listDonations({
            include: 'donor',
            page: SIMPLE_PAGE_ID,
            redactAnonymous: 'true',
        });
        expect(status).toBe(200);

        const anon = findByID(data, ANON_DONATION_ID);
        expect(anon).toBeTruthy();
        // Anonymous donor's PII is nulled at the DB layer...
        expect(anon?.donor?.anonymous).toBe(true);
        expect(anon?.donor?.firstName).toBeNull();
        expect(anon?.donor?.lastName).toBeNull();
        expect(anon?.donor?.company).toBeNull();
        expect(anon?.donor?.email).toBeNull();
        expect(anon?.donor?.phone).toBeNull();
        // ...but the donation row itself is intact.
        expect(anon?.amount).toBe(2500);

        // The non-anonymous donor's PII is still returned.
        const regular = findByID(data, TEST_DONATION_ID);
        expect(regular?.donor?.anonymous).toBe(false);
        expect(regular?.donor?.email).toBe(TEST_DONOR_EMAIL);
        expect(regular?.donor?.firstName).toBeTruthy();

        // The redacted PII must not leak anywhere in the payload.
        const raw = JSON.stringify(data);
        expect(raw).not.toContain(ANON_DONOR_EMAIL);
        expect(raw).not.toContain(ANON_DONOR_FIRST);
    });

    test('GET /v1/donations?include=donor (no redactAnonymous) — anonymous PII returned (default unchanged)', async () => {
        const { status, data } = await api.listDonations({
            include: 'donor',
            page: SIMPLE_PAGE_ID,
        });
        expect(status).toBe(200);

        const anon = findByID(data, ANON_DONATION_ID);
        expect(anon?.donor?.anonymous).toBe(true);
        expect(anon?.donor?.email).toBe(ANON_DONOR_EMAIL);
        expect(anon?.donor?.firstName).toBe(ANON_DONOR_FIRST);
    });

    test('GET /v1/donations?include=donor,page&redactAnonymous=true — page still included', async () => {
        const { status, data } = await api.listDonations({
            include: 'donor,page',
            page: SIMPLE_PAGE_ID,
            redactAnonymous: 'true',
        });
        expect(status).toBe(200);

        const anon = findByID(data, ANON_DONATION_ID);
        expect(anon?.donor?.firstName).toBeNull();
        expect(anon?.page?.id).toBe(SIMPLE_PAGE_ID);
    });

    test('GET /api/openapi.json — Donation schema exposes source', async () => {
        const res = await fetch(`${BASE_URL}/api/openapi.json`);
        expect(res.status).toBe(200);

        const spec = (await res.json()) as {
            components: {
                schemas: {
                    Donation: {
                        properties: { source: { enum: string[] } };
                        required: string[];
                    };
                };
            };
        };
        const donation = spec.components.schemas.Donation;

        expect(donation.properties.source.enum).toEqual(['stripe', 'external']);
        expect(donation.required).toContain('source');
    });
});

type DonationStats = { byPage: Record<string, { raised: number }> };

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

test.describe
    .serial('Donations API — external source', () => {
        const stamp = Date.now();
        const donationID = `dn_e2eext${stamp.toString(36)}`;
        const donor = {
            firstName: 'External',
            lastName: 'Donor',
            email: `e2e-ext-${stamp}@test.local`,
        };
        const amount = 150000;
        const receivedAt = new Date(stamp - 2 * DAY_MS).toISOString();
        const correctedAmount = 175000;
        const correctedReceivedAt = new Date(stamp - 3 * DAY_MS).toISOString();
        let pageID: string;

        const externalDonation = (overrides: Record<string, unknown> = {}) => ({
            id: donationID,
            pageID,
            source: 'external',
            amount,
            createdAt: receivedAt,
            visible: true,
            message: 'E2E external grant',
            ...overrides,
        });

        const getRaised = async () => {
            const { data: pageData } = await api.getPage(pageID);
            const { data: statsData } = await api.getDonationsStats({
                pages: pageID,
            });
            const pageRaised = (pageData as { raised: number }).raised;
            const statsRaised = (statsData as DonationStats).byPage[pageID]
                .raised;
            expect(statsRaised).toBe(pageRaised);
            return pageRaised;
        };

        const getRow = async (id: string) => {
            const { status, data } = await api.getDonation(id);
            expect(status).toBe(200);
            return data as Record<string, unknown>;
        };

        test.beforeAll(async () => {
            const { status, data } = await api.createPage({
                slug: `e2e-external-${stamp}`,
                kind: 'simple',
                name: 'E2E External Page',
                title: 'E2E External',
                status: 'published',
            });

            expect(status).toBe(201);
            pageID = (data as { id: string }).id;
        });

        test('POST /v1/donations — external donation is created and counts toward raised', async () => {
            const { status, data } = await api.createDonation({
                donation: externalDonation(),
                donor,
            });
            expect(status).toBe(201);

            const created = data as Record<string, unknown>;
            const stored = await getRow(donationID);

            for (const donation of [created, stored]) {
                expect(donation.source).toBe('external');
                expect(donation.amount).toBe(amount);
                expect(donation.fee).toBe(0);
                expect(donation.tipAmount).toBe(0);
                expect(donation.feeCovered).toBe(false);
                expect(donation.externalTransactionProvider).toBeNull();
                expect(donation.externalTransactionID).toBeNull();
                expect(
                    new Date(donation.createdAt as string).toISOString(),
                ).toBe(receivedAt);
                const updatedAt = new Date(donation.updatedAt as string);
                expect(updatedAt.getTime()).toBeGreaterThan(
                    new Date(receivedAt).getTime(),
                );
                expect(Math.abs(Date.now() - updatedAt.getTime())).toBeLessThan(
                    5 * MINUTE_MS,
                );
            }

            expect(await getRaised()).toBe(amount);
        });

        test('POST /v1/donations — replaying an external donation keeps one row', async () => {
            const replay = await api.createDonation({
                donation: externalDonation(),
                donor,
            });
            expect(replay.status).toBe(201);

            const { data: rows } = await api.listDonations({ page: pageID });
            expect(rows as unknown[]).toHaveLength(1);
            expect(await getRaised()).toBe(amount);
            expect(
                new Date(
                    (await getRow(donationID)).createdAt as string,
                ).toISOString(),
            ).toBe(receivedAt);

            const corrected = await api.createDonation({
                donation: externalDonation({
                    amount: correctedAmount,
                    createdAt: correctedReceivedAt,
                }),
                donor,
            });
            expect(corrected.status).toBe(201);

            const stored = await getRow(donationID);
            expect(stored.amount).toBe(correctedAmount);
            expect(new Date(stored.createdAt as string).toISOString()).toBe(
                correctedReceivedAt,
            );
            expect(stored.source).toBe('external');
            expect(await getRaised()).toBe(correctedAmount);
        });

        test('POST /v1/donations — rejects external donations that break the constraints', async () => {
            const cases: [string, Record<string, unknown>][] = [
                ['fee', { fee: 100 }],
                ['tipAmount', { tipAmount: 100 }],
                ['feeCovered', { feeCovered: true }],
                [
                    'externalTransactionProvider only',
                    { externalTransactionProvider: 'stripe' },
                ],
                [
                    'externalTransactionID only',
                    { externalTransactionID: 'pi_e2eexternal' },
                ],
                ['missing createdAt', { createdAt: undefined }],
                [
                    'future createdAt',
                    {
                        createdAt: new Date(
                            Date.now() + 60 * MINUTE_MS,
                        ).toISOString(),
                    },
                ],
                ['date-only createdAt', { createdAt: '2026-01-15' }],
                ['missing id', { id: undefined }],
                ['id with the wrong prefix', { id: 'pg_abc' }],
                ['id that is too long', { id: `dn_${'a'.repeat(18)}` }],
                ['zero amount', { amount: 0 }],
            ];

            for (const [label, overrides] of cases) {
                const { status } = await api.createDonation({
                    donation: externalDonation(overrides),
                    donor,
                });
                expect(status, label).toBe(400);
            }

            const { data: rows } = await api.listDonations({ page: pageID });
            expect(rows as unknown[]).toHaveLength(1);
        });

        test('POST /v1/donations — source cannot be changed on an existing donation', async () => {
            const toStripe = await api.createDonation({
                donation: externalDonation({
                    source: undefined,
                    createdAt: undefined,
                }),
                donor,
            });
            expect(toStripe.status).toBe(409);

            const toExternal = await api.createDonation({
                donation: externalDonation({ id: TEST_DONATION_ID }),
                donor,
            });
            expect(toExternal.status).toBe(409);

            const external = await getRow(donationID);
            expect(external.source).toBe('external');
            expect(external.amount).toBe(correctedAmount);
            expect(new Date(external.createdAt as string).toISOString()).toBe(
                correctedReceivedAt,
            );

            const seeded = await getRow(TEST_DONATION_ID);
            expect(seeded.source).toBe('stripe');
            expect(seeded.amount).toBe(5000);
        });

        test('POST /v1/pages/{id}/refund — skips external donations', async () => {
            const { status, data } = await api.refundPage(pageID);
            const result = data as {
                refunded: string[];
                skippedNoTransaction: string[];
            };

            expect(status).toBe(200);
            expect(result.skippedNoTransaction).toContain(donationID);
            expect(result.refunded).toEqual([]);
            expect((await getRow(donationID)).refunded).toBe(false);
        });
    });
