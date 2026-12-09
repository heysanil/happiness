import { relations, sql } from 'drizzle-orm';
import {
    bigint,
    boolean,
    index,
    json,
    mysqlEnum,
    mysqlTableCreator,
    text,
    timestamp,
    varchar,
} from 'drizzle-orm/mysql-core';
import { createInsertSchema, createSelectSchema } from 'drizzle-zod';
import { HappinessConfig } from 'happiness.config';
import { generateID, Prefixes } from 'src/util/generateID';
import { z } from 'zod';

const mysqlTable = mysqlTableCreator(
    (name) => `${HappinessConfig.databaseTablePrefix}_${name}`,
);

export const presetItemSchema = z.object({
    amount: z.number().int().positive(),
    name: z
        .string()
        .max(100)
        .nullish()
        .transform((v) => (v ? v : undefined)),
    description: z
        .string()
        .max(200)
        .nullish()
        .transform((v) => (v ? v : undefined)),
});

export const presetsSchema = z.array(presetItemSchema).min(1).max(10);

export type PresetItem = z.infer<typeof presetItemSchema>;

const PagesColumns = {
    id: varchar('id', { length: 20 })
        .primaryKey()
        .$defaultFn(() => generateID(Prefixes.Page)),
    createdAt: timestamp('created_at', { fsp: 3 })
        .notNull()
        .default(sql`CURRENT_TIMESTAMP(3)`),
    updatedAt: timestamp('updated_at', { fsp: 3 })
        .notNull()
        .default(sql`CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)`),
    slug: varchar('slug', { length: 255 }).notNull().unique(),
    kind: mysqlEnum('kind', ['simple', 'story']).notNull(),
    name: varchar('name', { length: 255 }).notNull(),
    organizer: varchar('organizer', { length: 255 })
        .notNull()
        .default(HappinessConfig.name),
    organizerPicture: text('organizer_picture'),
    fsProject: varchar('fs_project', { length: 255 }),
    title: varchar('title', { length: 255 }).notNull(),
    subtitle: varchar('subtitle', { length: 255 }),
    story: text('story'),
    bannerType: mysqlEnum('banner_type', ['image', 'embed']),
    bannerURL: text('banner_url'),
    goal: bigint('goal', { mode: 'number' }),
    raised: bigint('raised', { mode: 'number' }),
    currency: mysqlEnum('goal_currency', ['usd']),
    showRelatedPages: boolean('show_related_pages').notNull().default(false),
    hideAmountRaised: boolean('hide_amount_raised').notNull().default(false),
    presets: json('presets').$type<PresetItem[]>(),
    status: mysqlEnum('status', ['draft', 'published', 'inactive'])
        .notNull()
        .default('published'),
} as const;

export const pages = mysqlTable('pages', PagesColumns);
export const pagesDeleted = mysqlTable('pages_deleted', PagesColumns);

export const DonationsColumns = {
    id: varchar('id', { length: 20 })
        .primaryKey()
        .$defaultFn(() => generateID(Prefixes.Donation)),
    createdAt: timestamp('created_at', { fsp: 3 })
        .notNull()
        .default(sql`CURRENT_TIMESTAMP(3)`),
    updatedAt: timestamp('updated_at', { fsp: 3 })
        .notNull()
        .default(sql`CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)`),
    pageID: varchar('page_id', { length: 255 }).notNull(),
    donorID: varchar('donor_id', { length: 255 }).notNull(),
    amount: bigint('amount', { mode: 'number' }).notNull().default(0),
    amountCurrency: mysqlEnum('amount_currency', ['usd'])
        .notNull()
        .default('usd'),
    fee: bigint('fee', { mode: 'number' }).notNull().default(0),
    feeCurrency: mysqlEnum('fee_currency', ['usd']).notNull().default('usd'),
    feeCovered: boolean('fee_covered').notNull().default(false),
    tipAmount: bigint('tip_amount', { mode: 'number' }).notNull().default(0),
    visible: boolean('visible').notNull().default(false),
    message: text('message'),
    externalTransactionProvider: mysqlEnum('external_transaction_provider', [
        'stripe',
    ]),
    externalTransactionID: varchar('external_transaction_id', {
        length: 255,
    }).unique(),
    refunded: boolean('refunded').notNull().default(false),
    source: mysqlEnum('source', ['stripe', 'external'])
        .notNull()
        .default('stripe'),
} as const;

export const donations = mysqlTable('donations', DonationsColumns, (table) => ({
    // Donation aggregates are always scoped to a set of pages and then
    // windowed by creation date, so `pageID` leads and `createdAt` follows:
    // the same index serves both the all-time and since-date aggregates.
    pageCreatedAtIdx: index('page_created_at_idx').on(
        table.pageID,
        table.createdAt,
    ),
    donorIdx: index('donor_idx').on(table.donorID),
}));
export const donationsDeleted = mysqlTable(
    'donations_deleted',
    DonationsColumns,
);

export const DonorsColumns = {
    id: varchar('id', { length: 20 })
        .primaryKey()
        .$defaultFn(() => generateID(Prefixes.Donor)),
    createdAt: timestamp('created_at', { fsp: 3 })
        .notNull()
        .default(sql`CURRENT_TIMESTAMP(3)`),
    updatedAt: timestamp('updated_at', { fsp: 3 })
        .notNull()
        .default(sql`CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)`),
    firstName: varchar('first_name', { length: 255 }).notNull(),
    lastName: varchar('last_name', { length: 255 }).notNull(),
    company: varchar('company', { length: 255 }),
    email: varchar('email', { length: 255 }).notNull().unique(),
    phone: varchar('phone', { length: 20 }),
    anonymous: boolean('anonymous').notNull().default(false),
} as const;

export const donors = mysqlTable('donors', DonorsColumns);
export const donorsDeleted = mysqlTable('donors_deleted', DonorsColumns);

export const pagesRelations = relations(pages, ({ many }) => ({
    donations: many(donations),
}));

export const donationsRelations = relations(donations, ({ one }) => ({
    page: one(pages, { fields: [donations.pageID], references: [pages.id] }),
    donor: one(donors, {
        fields: [donations.donorID],
        references: [donors.id],
    }),
}));

export const donorsRelations = relations(donors, ({ many }) => ({
    donations: many(donations),
}));

export const insertPageSchema = createInsertSchema(pages, {
    presets: presetsSchema.nullable().optional(),
}).omit({
    id: true,
    createdAt: true,
    updatedAt: true,
});
export const updatePageSchema = insertPageSchema.deepPartial().extend({
    presets: presetsSchema.nullable().optional(),
});
export const selectPageSchema = createSelectSchema(pages, {
    presets: presetsSchema.nullable(),
});

export const insertDonationSchema = createInsertSchema(donations)
    .partial({ id: true })
    .omit({
        // id: true,
        createdAt: true,
        updatedAt: true,
    });
const EXTERNAL_CREATED_AT_SKEW_MS = 60_000;

export const insertExternalDonationSchema = insertDonationSchema
    .omit({ donorID: true })
    .extend({
        id: z
            .string()
            .regex(new RegExp(`^${Prefixes.Donation}_[A-Za-z0-9]{1,17}$`)),
        source: z.literal('external'),
        amount: z.number().int().positive(),
        createdAt: z
            .string()
            .datetime({ offset: true })
            .transform((value) => new Date(value))
            .refine(
                (date) =>
                    date.getTime() <= Date.now() + EXTERNAL_CREATED_AT_SKEW_MS,
                {
                    message: 'must not be in the future',
                },
            ),
        fee: z.literal(0).default(0),
        tipAmount: z.literal(0).default(0),
        feeCovered: z.literal(false).default(false),
        externalTransactionProvider: z.null().default(null),
        externalTransactionID: z.null().default(null),
    });
export const updateDonationSchema = insertDonationSchema.deepPartial();
export const selectDonationSchema = createSelectSchema(donations);

export const insertDonorSchema = createInsertSchema(donors).omit({
    id: true,
    createdAt: true,
    updatedAt: true,
});
export const updateDonorSchema = insertDonorSchema.deepPartial();
export const selectDonorSchema = createSelectSchema(donors);

export type Page = z.infer<typeof selectPageSchema>;
export type Donation = z.infer<typeof selectDonationSchema>;
export type Donor = z.infer<typeof selectDonorSchema>;
