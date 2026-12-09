import { db } from '@db/init';
import { validateReturn } from '@db/ops/shared';
import {
    donations,
    donors,
    insertDonationSchema,
    insertDonorSchema,
    insertExternalDonationSchema,
    pages,
    selectDonationSchema,
} from '@db/schema';
import { eq } from 'drizzle-orm';
import { generateID, Prefixes } from 'src/util/generateID';
import { HappinessError } from 'src/util/HappinessError';
import type { z } from 'zod';

/**
 * Creates a new donation, upserting the donor data.
 *
 * Stripe donations (`source` omitted or `'stripe'`) come from the payment webhook or the root-only POST route. An `external` donation is a gift paid outside Stripe: it must satisfy `insertExternalDonationSchema`, is keyed by the caller's `id`, and takes `createdAt` as the date received. A donation's `source` cannot change after creation.
 *
 * @param body - The initial values for the donation.
 * @param donor - The initial values for the donor. Requires first name, last name, and email. If the donor's email already exists, it will be updated.
 */
export const upsertDonation = async (
    body: z.infer<typeof insertDonationSchema> | unknown,
    donor: z.infer<typeof insertDonorSchema> | unknown,
) => {
    const now = new Date();

    const base = await insertDonationSchema
        .omit({ donorID: true })
        .parseAsync(body);
    let validated = base;
    let receivedAt: Date | undefined;
    if (base.source === 'external') {
        const { createdAt, ...external } =
            await insertExternalDonationSchema.parseAsync(body);
        validated = external;
        receivedAt = createdAt;
    }
    const { source: requestedSource, ...updatableFields } = validated;
    const source = requestedSource ?? 'stripe';
    const validatedDonor = await insertDonorSchema.parseAsync(donor);

    const id = validated.id || generateID(Prefixes.Donation);

    const query = await db.transaction(async (tx) => {
        // Ensure page exists
        const pageQuery = await tx.query.pages.findFirst({
            columns: { id: true },
            where: eq(pages.id, validated.pageID),
        });

        if (!pageQuery?.id) {
            try {
                tx.rollback();
            } catch (_e) {
                // Graceful catch so we can throw a more helpful error
            }
            throw new HappinessError('No such page found', 404, {
                pageQuery,
                validated,
                validatedDonor,
            });
        }

        // Upsert donor
        const donorQuery = await tx
            .insert(donors)
            .values({
                ...validatedDonor,
                createdAt: now,
                updatedAt: now,
            })
            .onDuplicateKeyUpdate({
                set: {
                    ...validatedDonor,
                },
            });

        // Retrieve donor ID
        const donorData = await tx.query.donors.findFirst({
            where: eq(donors.email, validatedDonor.email),
        });

        if (!donorData?.id) {
            try {
                tx.rollback();
            } catch (_e) {
                // Graceful catch so we can throw a more helpful error
            }
            throw new HappinessError('Failed to create or update donor', 500, {
                body,
                donor,
                donorQuery,
                donorData,
            });
        }

        // If the donation already exists and has been refunded, skip the update
        if (validated.id) {
            const existing = await tx.query.donations.findFirst({
                where: eq(donations.id, validated.id),
                columns: { refunded: true, source: true },
            });
            if (existing?.refunded) {
                try {
                    tx.rollback();
                } catch (_e) {
                    // Graceful catch so we can throw a more helpful error
                }
                throw new HappinessError(
                    'Donation has been refunded and cannot be updated',
                    409,
                    { id: validated.id },
                );
            }
            if (existing && existing.source !== source) {
                try {
                    tx.rollback();
                } catch (_e) {
                    // Graceful catch so we can throw a more helpful error
                }
                throw new HappinessError(
                    'Donation source cannot be changed',
                    409,
                    { id: validated.id },
                );
            }
        }

        const donationData = {
            feeCovered: false,
            message: null,
            externalTransactionProvider: null,
            externalTransactionID: null,
            ...validated,
            source,
            donorID: donorData.id,
            id,
            createdAt: receivedAt ?? now,
            // Write time even when createdAt is a past received date, so updated_at cursors see the row.
            updatedAt: now,
        };

        // Insert donation
        await tx
            .insert(donations)
            .values(donationData)
            .onDuplicateKeyUpdate({
                set: {
                    ...updatableFields,
                    donorID: donorData.id,
                    ...(receivedAt && { createdAt: receivedAt }),
                },
            });

        return donationData;
    });

    return validateReturn(selectDonationSchema, query);
};
