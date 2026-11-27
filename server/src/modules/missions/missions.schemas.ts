import { z } from 'zod';
import {
  CANONICAL_BUILDING_IDS,
  DEPARTMENT_IDS,
  DISTRICT_IDS,
} from '../../utils/citizenPlacement';

export const MISSION_CATEGORIES = [
  'EXPLORATION',
  'ENGINEERING',
  'BIOSCIENCE',
  'RESEARCH',
  'SECURITY',
  'COMMUNICATIONS',
  'COMMUNITY',
] as const;

export const MISSION_TYPES = ['INDIVIDUAL', 'COLLABORATIVE'] as const;
export const MISSION_DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD', 'ELITE'] as const;
export const MISSION_STATUSES = [
  'UPCOMING',
  'AVAILABLE',
  'ACTIVE',
  'COMPLETED',
  'EXPIRED',
  'CANCELLED',
] as const;

export const listMissionsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  category: z.enum([...MISSION_CATEGORIES, 'ALL']).optional().default('ALL'),
  difficulty: z.enum([...MISSION_DIFFICULTIES, 'ALL']).optional().default('ALL'),
  department: z.enum([...DEPARTMENT_IDS, 'ALL', 'OPEN']).optional().default('ALL'),
  districtId: z.enum([...DISTRICT_IDS, 'ALL']).optional().default('ALL'),
  missionType: z.enum([...MISSION_TYPES, 'ALL']).optional().default('ALL'),
  status: z.enum([...MISSION_STATUSES, 'ALL', 'EXPIRING']).optional().default('ALL'),
  sort: z.enum(['newest', 'rewards', 'expiring']).optional().default('newest'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

export const toggleObjectiveSchema = z.object({
  objectiveId: z.string().uuid('Invalid objective ID'),
  completed: z.boolean().optional().default(true),
});

export const submitMissionSchema = z
  .object({
    summary: z
      .string()
      .trim()
      .min(8, 'Mission log summary must be at least 8 characters')
      .max(600, 'Mission log summary cannot exceed 600 characters'),
    evidenceNotes: z.string().trim().max(1200).optional(),
  })
  .strict();

export const adminCreateMissionSchema = z
  .object({
    title: z.string().trim().min(4).max(120),
    description: z.string().trim().min(12).max(1500),
    category: z.enum(MISSION_CATEGORIES),
    missionType: z.enum(MISSION_TYPES).default('INDIVIDUAL'),
    difficulty: z.enum(MISSION_DIFFICULTIES).default('MEDIUM'),
    status: z.enum(['UPCOMING', 'AVAILABLE', 'ACTIVE']).default('AVAILABLE'),
    departmentSlug: z.enum(DEPARTMENT_IDS).nullable().optional(),
    districtId: z.enum(DISTRICT_IDS),
    buildingId: z.enum(CANONICAL_BUILDING_IDS).nullable().optional(),
    xpReward: z.coerce.number().int().min(10).max(5000).optional(),
    ccReward: z.coerce.number().int().min(5).max(5000).optional(),
    requiredContribution: z.coerce.number().int().min(0).max(500000).optional().default(0),
    maxParticipants: z.coerce.number().int().min(1).max(1000).nullable().optional(),
    requiresReview: z.boolean().optional().default(false),
    startsAt: z.string().datetime().optional(),
    expiresAt: z.string().datetime().nullable().optional(),
    objectives: z
      .array(
        z.object({
          title: z.string().trim().min(3).max(120),
          description: z.string().trim().max(300).optional(),
        })
      )
      .min(1, 'At least one objective is required')
      .max(8),
  })
  .strict();

export const adminUpdateMissionSchema = z
  .object({
    title: z.string().trim().min(4).max(120).optional(),
    description: z.string().trim().min(12).max(1500).optional(),
    difficulty: z.enum(MISSION_DIFFICULTIES).optional(),
    status: z.enum(MISSION_STATUSES).optional(),
    xpReward: z.coerce.number().int().min(10).max(5000).optional(),
    ccReward: z.coerce.number().int().min(5).max(5000).optional(),
    requiredContribution: z.coerce.number().int().min(0).max(500000).optional(),
    maxParticipants: z.coerce.number().int().min(1).max(1000).nullable().optional(),
    requiresReview: z.boolean().optional(),
    expiresAt: z.string().datetime().nullable().optional(),
  })
  .strict();

export const adminReviewSubmissionSchema = z
  .object({
    submissionId: z.string().uuid(),
    decision: z.enum(['APPROVED', 'REJECTED']),
    reviewNote: z.string().trim().max(500).optional(),
  })
  .strict();
