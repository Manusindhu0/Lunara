import type {
  ContributionType,
  MissionCategory,
  MissionDifficulty,
} from '@prisma/client';

export interface RewardRule {
  xp: number;
  cc: number;
}

export const MISSION_REWARD_RULES: Record<MissionDifficulty, RewardRule> = {
  EASY: { xp: 50, cc: 25 },
  MEDIUM: { xp: 150, cc: 75 },
  HARD: { xp: 300, cc: 150 },
  ELITE: { xp: 600, cc: 300 },
};

export const MISSION_DIFFICULTY_CONTRIBUTION_POINTS: Record<MissionDifficulty, number> = {
  EASY: 100,
  MEDIUM: 250,
  HARD: 500,
  ELITE: 1000,
};

export const CATEGORY_TO_CONTRIBUTION_TYPE: Record<MissionCategory, ContributionType> = {
  EXPLORATION: 'EXPLORATION',
  ENGINEERING: 'ENERGY',
  BIOSCIENCE: 'AGRICULTURE',
  RESEARCH: 'RESEARCH',
  SECURITY: 'SECURITY',
  COMMUNICATIONS: 'COMMUNICATIONS',
  COMMUNITY: 'COMMUNITY',
};

export interface LevelProgressInfo {
  level: number;
  xp: number;
  currentLevelMinXp: number;
  nextLevelMinXp: number;
  xpIntoLevel: number;
  xpNeededForNextLevel: number;
  progressPercent: number;
  rankTitle: string;
}

export function xpRequiredForLevel(level: number): number {
  if (level <= 1) return 0;
  const offset = level - 1;
  return Math.round(12 * offset * offset + 38 * offset);
}

export function calculateLevelFromXp(xp: number): number {
  const safeXp = Math.max(0, Math.floor(xp));
  let level = 1;
  while (level < 100 && xpRequiredForLevel(level + 1) <= safeXp) {
    level += 1;
  }
  return level;
}

export const CAREER_MILESTONES = [
  { level: 1, title: 'New Arrival' },
  { level: 5, title: 'Active Citizen' },
  { level: 10, title: 'Specialist' },
  { level: 20, title: 'Senior Specialist' },
  { level: 30, title: 'Department Leader Candidate' },
  { level: 40, title: 'Veteran Citizen' },
  { level: 50, title: 'Colony Veteran' },
] as const;

export function getRankTitleForLevel(level: number): string {
  let matched: string = CAREER_MILESTONES[0].title;
  for (const milestone of CAREER_MILESTONES) {
    if (level >= milestone.level) {
      matched = milestone.title;
    }
  }
  return matched;
}

// Preserves admin-appointed leadership titles (Department Lead, Mission Commander, Colony Council)
const PRIVILEGED_DISPLAY_RANKS = new Set([
  'Department Lead',
  'Mission Commander',
  'Colony Council',
]);

export function resolveCareerRankAfterLevelUp(
  currentRank: string,
  newLevel: number
): string {
  if (PRIVILEGED_DISPLAY_RANKS.has(currentRank)) {
    return currentRank;
  }
  if (newLevel < 5 && currentRank === 'Citizen') {
    return 'Citizen';
  }
  return getRankTitleForLevel(newLevel);
}

export function getLevelProgress(xp: number): LevelProgressInfo {
  const safeXp = Math.max(0, Math.floor(xp));
  const level = calculateLevelFromXp(safeXp);
  const currentLevelMinXp = xpRequiredForLevel(level);
  const nextLevelMinXp = xpRequiredForLevel(level + 1);
  const span = Math.max(1, nextLevelMinXp - currentLevelMinXp);
  const xpIntoLevel = Math.max(0, safeXp - currentLevelMinXp);
  const xpNeededForNextLevel = Math.max(0, nextLevelMinXp - safeXp);
  const progressPercent = Math.min(100, Math.round((xpIntoLevel / span) * 100));

  return {
    level,
    xp: safeXp,
    currentLevelMinXp,
    nextLevelMinXp,
    xpIntoLevel,
    xpNeededForNextLevel,
    progressPercent,
    rankTitle: getRankTitleForLevel(level),
  };
}

export interface CivilizationStageConfig {
  stage: number;
  name: string;
  description: string;
  minScore: number;
  minCompletedProjects: number;
  minCompletedMissions: number;
}

export const CIVILIZATION_STAGES: CivilizationStageConfig[] = [
  {
    stage: 1,
    name: 'INITIAL SETTLEMENT',
    description: 'Early founding outpost establishing core life support, power grids, and citizen presence.',
    minScore: 0,
    minCompletedProjects: 0,
    minCompletedMissions: 0,
  },
  {
    stage: 2,
    name: 'ESTABLISHED COLONY',
    description: 'Operational lunar districts with recurring EVA missions and first expanded infrastructure.',
    minScore: 2500,
    minCompletedProjects: 1,
    minCompletedMissions: 5,
  },
  {
    stage: 3,
    name: 'DEVELOPING CIVILIZATION',
    description: 'Multi-district collaborative expansion with robust research, bioscience, and industrial throughput.',
    minScore: 15000,
    minCompletedProjects: 3,
    minCompletedMissions: 15,
  },
  {
    stage: 4,
    name: 'ADVANCED COLONY',
    description: 'High-capacity lunar civilization across all six districts with deep-space relay autonomy.',
    minScore: 45000,
    minCompletedProjects: 6,
    minCompletedMissions: 35,
  },
  {
    stage: 5,
    name: 'SELF-SUSTAINING CIVILIZATION',
    description: 'Permanent closed-loop lunar civilization capable of autonomous growth and orbital stewardship.',
    minScore: 100000,
    minCompletedProjects: 10,
    minCompletedMissions: 70,
  },
];

export function evaluateCivilizationStage(params: {
  developmentScore: number;
  completedProjects: number;
  completedMissions: number;
}): CivilizationStageConfig {
  let active = CIVILIZATION_STAGES[0];
  for (const stage of CIVILIZATION_STAGES) {
    if (
      params.developmentScore >= stage.minScore &&
      params.completedProjects >= stage.minCompletedProjects &&
      params.completedMissions >= stage.minCompletedMissions
    ) {
      active = stage;
    }
  }
  return active;
}
