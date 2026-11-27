export interface RecruitmentLevelRule {
  level: number;
  title: string;
  minQualified: number;
  badgeIcon: string;
}

export interface RecruitmentMilestoneRule {
  key: string;
  targetCount: number;
  xp: number;
  cc: number;
  title: string;
  achievementSlug: string;
  description: string;
}

export const REFERRAL_ATTRIBUTION_TTL_DAYS = 30;
export const REFERRAL_ATTRIBUTION_TTL_MS =
  REFERRAL_ATTRIBUTION_TTL_DAYS * 24 * 60 * 60 * 1000;
export const REFERRAL_COOKIE_NAME = 'lunar_ref';

export const BASE_QUALIFIED_REFERRAL_REWARD = {
  xp: 100,
  cc: 50,
} as const;

export const RECRUITMENT_INVITATION_MESSAGE =
  'Your place in the next civilization is waiting. Join LUNAR and become part of something bigger.';

export const RECRUITMENT_LEVELS: readonly RecruitmentLevelRule[] = [
  { level: 1, title: 'Pathfinder', minQualified: 1, badgeIcon: 'Compass' },
  { level: 2, title: 'Recruiter', minQualified: 3, badgeIcon: 'Users' },
  { level: 3, title: 'Colony Ambassador', minQualified: 5, badgeIcon: 'Award' },
  { level: 4, title: 'Pioneer', minQualified: 10, badgeIcon: 'Rocket' },
  { level: 5, title: 'Civilization Builder', minQualified: 25, badgeIcon: 'Building2' },
  { level: 6, title: 'Legendary Founder', minQualified: 50, badgeIcon: 'Crown' },
] as const;

export const RECRUITMENT_MILESTONES: readonly RecruitmentMilestoneRule[] = [
  {
    key: 'RECRUIT_1',
    targetCount: 1,
    xp: 150,
    cc: 75,
    title: 'Pathfinder',
    achievementSlug: 'RECRUITMENT_PATHFINDER',
    description: 'Recruit your first qualified LUNAR citizen into Selenia Prime.',
  },
  {
    key: 'RECRUIT_3',
    targetCount: 3,
    xp: 300,
    cc: 150,
    title: 'Recruiter',
    achievementSlug: 'RECRUITMENT_RECRUITER',
    description: 'Bring 3 qualified verified citizens into the lunar civilization.',
  },
  {
    key: 'RECRUIT_5',
    targetCount: 5,
    xp: 500,
    cc: 250,
    title: 'Colony Ambassador',
    achievementSlug: 'RECRUITMENT_AMBASSADOR',
    description: 'Reach 5 qualified recruits across Selenia Prime.',
  },
  {
    key: 'RECRUIT_10',
    targetCount: 10,
    xp: 1000,
    cc: 500,
    title: 'Pioneer',
    achievementSlug: 'RECRUITMENT_PIONEER',
    description: 'Expand the colony with 10 verified, active citizens.',
  },
  {
    key: 'RECRUIT_25',
    targetCount: 25,
    xp: 2000,
    cc: 1000,
    title: 'Civilization Builder',
    achievementSlug: 'RECRUITMENT_BUILDER',
    description: 'Lead civilization growth by recruiting 25 qualified colonists.',
  },
  {
    key: 'RECRUIT_50',
    targetCount: 50,
    xp: 4000,
    cc: 2000,
    title: 'Legendary Founder',
    achievementSlug: 'RECRUITMENT_FOUNDER',
    description: 'Achieve historic recruitment scale with 50 qualified LUNAR citizens.',
  },
] as const;

export function resolveRecruitmentLevel(qualifiedCount: number): {
  level: number;
  title: string;
} {
  let matchedLevel = 0;
  let matchedTitle = 'Unranked';
  for (const tier of RECRUITMENT_LEVELS) {
    if (qualifiedCount >= tier.minQualified) {
      matchedLevel = tier.level;
      matchedTitle = tier.title;
    }
  }
  return { level: matchedLevel, title: matchedTitle };
}

export function getNextRecruitmentLevel(qualifiedCount: number): {
  level: number;
  title: string;
  minQualified: number;
  remaining: number;
} | null {
  for (const tier of RECRUITMENT_LEVELS) {
    if (qualifiedCount < tier.minQualified) {
      return {
        level: tier.level,
        title: tier.title,
        minQualified: tier.minQualified,
        remaining: tier.minQualified - qualifiedCount,
      };
    }
  }
  return null;
}

/**
 * Normalizes emails for self-referral / alias-abuse detection without altering
 * stored user email addresses. Strips +subaddress tags and Gmail dots.
 */
export function canonicalizeEmailForFraudCheck(email: string): string {
  const [rawLocal = '', rawDomain = ''] = email.trim().toLowerCase().split('@');
  const domain = rawDomain === 'googlemail.com' ? 'gmail.com' : rawDomain;
  const plusIdx = rawLocal.indexOf('+');
  let local = plusIdx >= 0 ? rawLocal.slice(0, plusIdx) : rawLocal;
  if (domain === 'gmail.com') {
    local = local.replace(/\./g, '');
  }
  return `${local}@${domain}`;
}
