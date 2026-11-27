import type { DepartmentId, DistrictId } from './index';

export type MissionCategory =
  | 'EXPLORATION'
  | 'ENGINEERING'
  | 'BIOSCIENCE'
  | 'RESEARCH'
  | 'SECURITY'
  | 'COMMUNICATIONS'
  | 'COMMUNITY';

export type MissionType = 'INDIVIDUAL' | 'COLLABORATIVE';
export type MissionDifficulty = 'EASY' | 'MEDIUM' | 'HARD' | 'ELITE';
export type MissionStatus =
  | 'UPCOMING'
  | 'AVAILABLE'
  | 'ACTIVE'
  | 'COMPLETED'
  | 'EXPIRED'
  | 'CANCELLED';

export type ContributionType =
  | 'INFRASTRUCTURE'
  | 'RESEARCH'
  | 'EXPLORATION'
  | 'ENERGY'
  | 'AGRICULTURE'
  | 'SECURITY'
  | 'COMMUNICATIONS'
  | 'COMMUNITY';

export type ProjectStatus = 'UPCOMING' | 'ACTIVE' | 'COMPLETED' | 'PAUSED' | 'CANCELLED';

export interface MissionObjectiveDTO {
  id: string;
  sortOrder: number;
  title: string;
  description: string | null;
  objectiveType?: string;
  targetCount: number;
}

export interface MissionParticipantDTO {
  citizenId: string;
  username: string;
  displayName: string;
  suitColor: string;
  department: DepartmentId | string;
  status: string;
  contributedAmount: number;
  acceptedAt: string;
  completedAt: string | null;
}

export interface MissionSubmissionSummaryDTO {
  id: string;
  citizenId: string;
  displayName: string;
  summary: string;
  contributedAmount: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewNote: string | null;
  createdAt: string;
}

export interface MissionDTO {
  id: string;
  missionCode: string;
  title: string;
  description: string;
  category: MissionCategory;
  missionType: MissionType;
  difficulty: MissionDifficulty;
  status: MissionStatus;
  department: {
    slug: DepartmentId;
    name: string;
    accentColor: string;
  } | null;
  districtId: DistrictId;
  buildingId: string | null;
  xpReward: number;
  ccReward: number;
  requiredContribution: number;
  currentContribution: number;
  remainingContribution: number;
  progressPercent: number;
  maxParticipants: number | null;
  participantCount: number;
  requiresReview: boolean;
  completionCondition: string;
  startsAt: string;
  expiresAt: string | null;
  completedAt: string | null;
  objectives: MissionObjectiveDTO[];
  participants: MissionParticipantDTO[];
  myParticipation: {
    id: string;
    status: string;
    completedObjectiveIds: string[];
    contributedAmount: number;
    acceptedAt: string;
    completedAt: string | null;
  } | null;
  recentSubmissions: MissionSubmissionSummaryDTO[];
}

export interface ProjectParticipantDTO {
  citizenId: string;
  username: string;
  displayName: string;
  suitColor: string;
  department: string;
  totalContributed: number;
  rewardGranted: boolean;
  joinedAt: string;
}

export interface ColonyProjectDTO {
  id: string;
  projectCode: string;
  title: string;
  description: string;
  districtId: DistrictId;
  buildingId: string | null;
  department: {
    slug: DepartmentId;
    name: string;
    accentColor: string;
  };
  contributionType: ContributionType;
  status: ProjectStatus;
  requiredContribution: number;
  currentContribution: number;
  remainingContribution: number;
  progressPercent: number;
  xpRewardPool: number;
  ccRewardPool: number;
  developmentBoost: number;
  visualStateLabel: string;
  participantCount: number;
  participants: ProjectParticipantDTO[];
  myParticipation: {
    totalContributed: number;
    rewardGranted: boolean;
  } | null;
  completedAt: string | null;
  createdAt: string;
}

export interface ContributionRecordDTO {
  id: string;
  citizenId: string;
  citizenName: string;
  citizenUsername: string;
  suitColor: string;
  department: DepartmentId | string;
  departmentName: string;
  departmentAccent: string;
  districtId: DistrictId;
  buildingId: string | null;
  contributionType: ContributionType;
  sourceType: string;
  mission: { id: string; missionCode: string; title: string } | null;
  project: { id: string; projectCode: string; title: string } | null;
  amount: number;
  description: string;
  verificationStatus: 'VERIFIED' | 'PENDING' | 'DISPUTED' | 'REJECTED';
  createdAt: string;
}

export interface CitizenProgressionDTO {
  citizenId: string;
  rank: string;
  colonyCredits: number;
  progress: {
    level: number;
    xp: number;
    currentLevelMinXp: number;
    nextLevelMinXp: number;
    xpIntoLevel: number;
    xpNeededForNextLevel: number;
    progressPercent: number;
    rankTitle: string;
  };
  milestones: Array<{
    level: number;
    title: string;
    reached: boolean;
  }>;
  recentTransactions: Array<{
    id: string;
    transactionType: 'XP' | 'COLONY_CREDITS';
    amount: number;
    balanceAfter: number;
    reason: string;
    mission: { missionCode: string; title: string } | null;
    project: { projectCode: string; title: string } | null;
    createdAt: string;
  }>;
}

export interface DistrictDevelopmentDTO {
  districtId: DistrictId;
  name: string;
  population: number;
  developmentLevel: number;
  totalContribution: number;
  completedProjectsCount: number;
  activeProjectsCount: number;
  infrastructureScore: number;
  statusLabel: string;
  projects: Array<{
    id: string;
    projectCode: string;
    title: string;
    districtId: string;
    status: ProjectStatus;
    requiredContribution: number;
    currentContribution: number;
  }>;
}

export interface CivilizationOverviewDTO {
  stage: number;
  stageName: string;
  stageDescription: string;
  developmentScore: number;
  totalCitizens: number;
  activeMissions: number;
  completedProjects: number;
  completedMissions: number;
  totalContributions: number;
  nextStage: {
    stage: number;
    name: string;
    description: string;
    minScore: number;
    minCompletedProjects: number;
    minCompletedMissions: number;
  } | null;
  stageProgressPercent: number;
  stages: Array<{
    stage: number;
    name: string;
    description: string;
    minScore: number;
    minCompletedProjects: number;
    minCompletedMissions: number;
  }>;
  districts: DistrictDevelopmentDTO[];
  recentMilestones: Array<{
    id: string;
    eventType: string;
    title: string;
    description: string;
    districtId: string | null;
    citizen: { citizenId: string; displayName: string } | null;
    project: { projectCode: string; title: string } | null;
    createdAt: string;
  }>;
}

export interface LeaderboardEntryDTO {
  rank: number;
  citizenId: string;
  username: string;
  displayName: string;
  suitColor: string;
  department: DepartmentId;
  departmentName: string;
  departmentAccent: string;
  level: number;
  xp: number;
  totalContribution: number;
  monthlyContribution?: number;
  missionsCompleted: number;
  structuresContributed: number;
  metricValue: number;
  metricLabel: string;
  isFoundingCitizen: boolean;
  isDemo: false;
}

export interface ActivityEventDTO {
  id: string;
  eventType: string;
  title: string;
  description: string;
  districtId: DistrictId | null;
  metadata: unknown;
  createdAt: string;
  citizen: {
    citizenId: string;
    username: string;
    displayName: string;
    suitColor: string;
  } | null;
  mission: {
    id: string;
    missionCode: string;
    title: string;
  } | null;
  project: {
    id: string;
    projectCode: string;
    title: string;
  } | null;
  department: {
    slug: DepartmentId;
    name: string;
    accentColor: string;
  } | null;
}

export interface DepartmentOverviewDTO {
  id: DepartmentId;
  slug: DepartmentId;
  name: string;
  primaryDistrictId: DistrictId;
  districtId: DistrictId;
  description: string;
  accentColor: string;
  professions: string[];
  headCitizen: {
    citizenId: string;
    username: string;
    displayName: string;
    suitColor: string;
    careerRank: string;
  } | null;
  citizenCount: number;
  totalContribution: number;
  developmentLevel: number;
  completedMissionsCount: number;
  unlockedAchievementsCount: number;
  activeMissions: Array<{
    id: string;
    missionCode: string;
    title: string;
    category: MissionCategory;
    missionType: MissionType;
    difficulty: MissionDifficulty;
    status: MissionStatus;
    xpReward: number;
    ccReward: number;
    districtId: DistrictId;
    isDepartmentSpecific: boolean;
  }>;
  projects: Array<{
    id: string;
    projectCode: string;
    title: string;
    districtId: DistrictId;
    buildingId: string | null;
    status: ProjectStatus;
    requiredContribution: number;
    currentContribution: number;
    progressPercent: number;
    visualStateLabel: string;
  }>;
  recentActivity: Array<{
    id: string;
    eventType: string;
    title: string;
    description: string;
    districtId: string | null;
    createdAt: string;
    citizen: {
      citizenId: string;
      username: string;
      displayName: string;
      suitColor: string;
    } | null;
  }>;
}
