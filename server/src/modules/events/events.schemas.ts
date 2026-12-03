import { z } from 'zod';

export const EVENT_CATEGORIES = [
  'EXPLORATION',
  'ENGINEERING',
  'BIOSCIENCE',
  'RESEARCH',
  'SECURITY',
  'COMMUNICATIONS',
  'COMMUNITY',
  'CIVILIZATION',
] as const;

export const EVENT_STATUSES = [
  'DRAFT',
  'SCHEDULED',
  'REGISTRATION_OPEN',
  'UPCOMING',
  'LIVE',
  'COMPLETED',
  'CANCELLED',
] as const;

const optionalBooleanQuery = z.preprocess((val) => {
  if (val === undefined || val === null || val === '') return undefined;
  if (val === true || val === 'true' || val === '1') return true;
  if (val === false || val === 'false' || val === '0') return false;
  return val;
}, z.boolean().optional());

export const eventObjectiveInputSchema = z
  .object({
    title: z.string().trim().min(2, 'Objective title must be at least 2 characters').max(160),
    description: z.string().trim().max(1000).nullable().optional(),
    objectiveType: z.string().trim().min(1, 'Objective type is required').max(60),
    targetCount: z.coerce.number().int().min(1, 'targetCount must be at least 1').max(1_000_000),
    sortOrder: z.coerce.number().int().min(0).max(1000).optional(),
  })
  .strict();

export const createEventSchema = z
  .object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters').max(140),
    description: z.string().trim().min(10, 'Description must be at least 10 characters').max(5000),
    coverImageUrl: z.string().trim().url('Invalid coverImageUrl').max(500).nullable().optional(),
    category: z.enum(EVENT_CATEGORIES),
    status: z.enum(['DRAFT', 'SCHEDULED', 'REGISTRATION_OPEN', 'UPCOMING']).optional().default('DRAFT'),
    startsAt: z.coerce.date({ message: 'Valid startsAt datetime is required' }),
    endsAt: z.coerce.date({ message: 'Valid endsAt datetime is required' }),
    registrationDeadline: z.coerce.date().nullable().optional(),
    minParticipants: z.coerce.number().int().min(1).max(100_000).nullable().optional(),
    maxParticipants: z.coerce.number().int().min(1).max(100_000).nullable().optional(),
    participationRequirements: z.string().trim().max(1000).nullable().optional(),
    xpReward: z.coerce.number().int().min(0).max(20_000).optional().default(0),
    ccReward: z.coerce.number().int().min(0).max(20_000).optional().default(0),
    hostCitizenId: z.string().trim().max(64).nullable().optional(),
    objectives: z
      .array(eventObjectiveInputSchema)
      .min(1, 'At least one event objective is required')
      .max(20),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.endsAt <= val.startsAt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endsAt'],
        message: 'endsAt must be after startsAt',
      });
    }
    if (val.registrationDeadline && val.registrationDeadline > val.endsAt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['registrationDeadline'],
        message: 'registrationDeadline cannot be after endsAt',
      });
    }
    if (
      val.minParticipants != null &&
      val.maxParticipants != null &&
      val.maxParticipants < val.minParticipants
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxParticipants'],
        message: 'maxParticipants cannot be less than minParticipants',
      });
    }
  });

export const updateEventStatusSchema = z
  .object({
    status: z.enum(EVENT_STATUSES),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

export const contributeSchema = z
  .object({
    objectiveId: z.string().uuid('Invalid objectiveId'),
    quantity: z.coerce.number().int().min(1).max(100).default(1),
    contributionType: z.string().trim().min(1, 'contributionType is required').max(60),
    notes: z.string().trim().max(1000).optional(),
  })
  .strict();

export const postMessageSchema = z
  .object({
    content: z
      .string()
      .trim()
      .min(1, 'Message content cannot be empty')
      .max(2000, 'Message content cannot exceed 2000 characters'),
  })
  .strict();

export const listEventsQuerySchema = z.object({
  status: z.enum([...EVENT_STATUSES, 'ALL']).optional(),
  category: z.enum([...EVENT_CATEGORIES, 'ALL']).optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  upcoming: optionalBooleanQuery,
  past: optionalBooleanQuery,
  mine: optionalBooleanQuery,
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export const discussionQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(30),
});

export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventStatusInput = z.infer<typeof updateEventStatusSchema>;
export type ContributeInput = z.infer<typeof contributeSchema>;
export type PostMessageInput = z.infer<typeof postMessageSchema>;
export type ListEventsQuery = z.infer<typeof listEventsQuerySchema>;
export type DiscussionQuery = z.infer<typeof discussionQuerySchema>;
