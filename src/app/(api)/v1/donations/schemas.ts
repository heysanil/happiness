import {
    DonationProperties,
    DonationRequired,
    DonationSchema,
} from '@docs/oas/schemas/donations';
import { DonorSchema } from '@docs/oas/schemas/donors';
import { FilterParam } from '@docs/oas/schemas/filter';
import { IncludeParam } from '@docs/oas/schemas/include';
import { PageSchema } from '@docs/oas/schemas/pages';
import { timestampFilters } from '@docs/oas/schemas/timestamps';
import { errorResponses } from '@docs/oas/shared/errorResponses';
import type { OperationObject } from 'openapi3-ts/oas30';

export const DONATIONS_GET_SCHEMA: OperationObject = {
    operationId: 'listDonations',
    summary: 'List donations',
    description:
        'Retrieves a list of all donations, optionally filtered by query parameters.',
    tags: ['Donations'],
    parameters: [
        IncludeParam(['donor', 'page']),
        FilterParam('Page'),
        FilterParam('Donor'),
        ...timestampFilters,
        {
            name: 'redactAnonymous',
            in: 'query',
            description:
                "When true, anonymous donors' personally identifiable information (name, company, email, phone) is redacted at the database layer and returned as null. The donation and the donor's `anonymous` flag are still returned. Only takes effect when `donor` is included.",
            example: '?redactAnonymous=true',
            schema: {
                type: 'boolean',
            },
        },
    ],
    responses: {
        200: {
            description:
                'Returns an array of [Donation](/schemas/Donation) objects.',
            content: {
                'application/json': {
                    schema: {
                        type: 'array',
                        items: {
                            type: 'object',
                            properties: {
                                ...DonationProperties(true),
                                donor: {
                                    ...DonorSchema(true),
                                    type: 'object',
                                    description:
                                        'The donor who made this donation. Only included if the `include` query parameter includes `donor`.',
                                },
                                page: {
                                    ...PageSchema(true),
                                    type: 'object',
                                    description:
                                        'The page this donation was made to. Only included if the `include` query parameter includes `page`.',
                                },
                            },
                            required: DonationRequired,
                        },
                    },
                },
            },
        },
        ...errorResponses(),
    },
    security: [{ bearerAuth: [] }],
};

export const DONATIONS_POST_SCHEMA: OperationObject = {
    operationId: 'createDonation',
    summary: 'Create a donation',
    description:
        'Creates a donation with the supplied donation and donor data. The donation is upserted by `id` and the donor by email. To record a gift paid outside Stripe, set `source` to `external` and supply `id` and `createdAt`.',
    tags: ['Donations'],
    requestBody: {
        description:
            'Fields for creating a new Donation. You must provide both the donation information as well as donor information.',
        content: {
            'application/json': {
                schema: {
                    type: 'object',
                    properties: {
                        donor: {
                            ...DonorSchema(),
                            description:
                                'The information for the donor who made this donation.',
                        },
                        donation: {
                            ...DonationSchema(),
                            description:
                                'The information for this specific donation.',
                        },
                    },
                },
            },
        },
    },
    responses: {
        201: {
            description:
                'Returns the created [Donation](/schemas/Donation) object.',
            content: {
                'application/json': {
                    schema: {
                        $ref: '#/components/schemas/Donation',
                    },
                },
            },
        },
        409: {
            description:
                'Returned when the donation has been refunded or the request would change its `source`.',
            content: {
                'application/json': {
                    schema: {
                        $ref: '#/components/schemas/Error',
                    },
                },
            },
        },
        ...errorResponses(),
    },
    security: [{ bearerAuth: [] }],
};
