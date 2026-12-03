import type { ActivityEventDTO, ContributionRecordDTO, MissionDTO } from './phase4';

// ============================================================
// LUNAR — Phase 6: Real-Time Presence, Events & Hub DTO Types
// ============================================================

export type PublicPresenceStatus = 'ONLINE' | 'RECENTLY_ACTIVE' | 'OFFLINE';

export interface CitizenPresenceDTO {
  status: PublicPresenceStatus;
  lastSeenAt: string | null;
}

export interface PublicPresenceCitizenDTO {
  citizenId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  suitColor: string;
  department: string | null;
  departmentName: string | null;
  status: PublicPresenceStatus | 'AWAY' | string;
  lastSeenAt: string | null;
}

export interface OnlinePresenceResponseDTO {
  onlineCount: number;
  byDepartment: Record<string, number>;
  onlineCitizens: PublicPresenceCitizenDTO[];
  recentlyActiveCitizens: PublicPresenceCitizenDTO[];
}

export interface PresenceHeartbeatResponseDTO {
  ok: boolean;
  presence: {
    citizenId: string;
    status: string;
    lastSeenAt: string;
  };
}

// ---- Announcements ----

export interface AnnouncementAuthorDTO {
  citizenId: string | null;
  displayName: string;
}

export interface AnnouncementDTO {
  id: string;
  title: string;
  body: string;
  category: string;
  isPinned: boolean;
  publishedAt: string | null;
  expiresAt: string | null;
  isPublished: boolean;
  isExpired: boolean;
  author: AnnouncementAuthorDTO | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateAnnouncementInput {
  title: string;
  body: string;
  category?: string;
  isPinned?: boolean;
  expiresAt?: string | null;
  publish?: boolean;
}

export interface UpdateAnnouncementInput {
  title?: string;
  body?: string;
  category?: string;
  isPinned?: boolean;
  expiresAt?: string | null;
}

// ---- Events ----

export type EventCategory =
  | 'EXPLORATION'
  | 'ENGINEERING'
  | 'BIOSCIENCE'
  | 'RESEARCH'
  | 'SECURITY'
  | 'COMMUNICATIONS'
  | 'COMMUNITY'
  | 'CIVILIZATION';

export type EventStatus =
  | 'DRAFT'
  | 'SCHEDULED'
  | 'REGISTRATION_OPEN'
  | 'UPCOMING'
  | 'LIVE'
  | 'COMPLETED'
  | 'CANCELLED';

export type RegistrationStatus = 'REGISTERED' | 'WAITLISTED' | 'CANCELLED' | 'ATTENDED';

export type ContributionValidationStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED';

export interface EventObjectiveDTO {
  id: string;
  eventId: string;
  title: string;
  description: string | null;
  objectiveType: string;
  targetCount: number;
  currentCount: number;
  progressPercent: number;
  isCompleted: boolean;
  completedAt: string | null;
  sortOrder: number;
}

export interface EventRegistrationSummaryDTO {
  id: string;
  status: RegistrationStatus;
  registeredAt: string;
  cancelledAt: string | null;
}

export interface EventRegistrationDTO {
  id: string;
  eventId: string;
  citizenId: string;
  status: RegistrationStatus;
  registeredAt: string;
  cancelledAt: string | null;
}

export interface EventHostCitizenDTO {
  citizenId: string;
  username: string;
  displayName: string;
  suitColor: string;
}

export interface CivilizationEventDTO {
  id: string;
  title: string;
  slug: string;
  description: string;
  coverImageUrl: string | null;
  category: EventCategory;
  status: EventStatus;
  startsAt: string;
  endsAt: string;
  registrationDeadline: string | null;
  minParticipants: number | null;
  maxParticipants: number | null;
  participationRequirements: string | null;
  xpReward: number;
  ccReward: number;
  hostCitizen: EventHostCitizenDTO | null;
  objectives: EventObjectiveDTO[];
  registrationsCount: number;
  discussionCount: number;
  _count: {
    registrations: number;
  };
  isRegistered: boolean;
  myRegistration: EventRegistrationSummaryDTO | null;
  createdAt: string;
  updatedAt: string;
}

export interface EventDepartmentSummaryDTO {
  id: string;
  slug: string;
  name: string;
  accentColor: string;
}

export interface EventLeaderboardCitizenDTO {
  rank: number;
  citizenId: string;
  username: string;
  displayName: string;
  suitColor: string;
  careerRank: string;
  level: number;
  department: {
    slug: string;
    name: string;
    accentColor: string;
  };
  totalQuantity: number;
  contributionCount: number;
  firstContributionAt: string;
}

export interface EventDepartmentRankingDTO {
  rank: number;
  department: EventDepartmentSummaryDTO;
  totalQuantity: number;
  contributionCount: number;
  contributorCount: number;
}

export interface EventOnlineParticipantDTO {
  citizenId: string;
  username: string;
  displayName: string;
  suitColor: string;
  careerRank: string;
  department: {
    slug: string;
    name: string;
    accentColor: string;
  };
}

export interface CivilizationEventDetailDTO extends CivilizationEventDTO {
  waitlistCount: number;
  topContributors: EventLeaderboardCitizenDTO[];
  departmentRankings: EventDepartmentRankingDTO[];
  onlineParticipantsCount: number;
  onlineParticipants: EventOnlineParticipantDTO[];
}

export type EventSummaryDTO = CivilizationEventDTO;
export type EventDetailDTO = CivilizationEventDetailDTO;

export interface EventContributionDTO {
  id: string;
  eventId: string;
  objectiveId: string;
  quantity: number;
  contributionType: string;
  validationStatus: ContributionValidationStatus;
  notes: string | null;
  createdAt: string;
}

export interface SubmitEventContributionInput {
  objectiveId: string;
  quantity?: number;
  contributionType: string;
  notes?: string;
}

export interface SubmitEventContributionResponseDTO {
  contribution: EventContributionDTO;
  objectiveProgress: EventObjectiveDTO;
  allObjectivesCompleted: boolean;
  departmentRankings: EventDepartmentRankingDTO[];
}

export interface EventLeaderboardResponseDTO {
  eventId: string;
  slug: string;
  leaderboard: EventLeaderboardCitizenDTO[];
  citizenRankings: EventLeaderboardCitizenDTO[];
  departmentRankings: EventDepartmentRankingDTO[];
}

export interface EventResultsDTO {
  event: {
    id: string;
    title: string;
    slug: string;
    category: EventCategory;
    status: EventStatus;
    startsAt: string;
    endsAt: string;
    xpReward: number;
    ccReward: number;
  };
  durationMs: number;
  durationMinutes: number;
  participantCount: number;
  totalValidContributions: number;
  totalContributionQuantity: number;
  completedObjectivesCount: number;
  totalObjectivesCount: number;
  objectives: EventObjectiveDTO[];
  winningDepartment: EventDepartmentRankingDTO | null;
  departmentRankings: EventDepartmentRankingDTO[];
  topContributors: EventLeaderboardCitizenDTO[];
  rewardsDistributed: {
    count: number;
    totalXpGranted: number;
    totalCcGranted: number;
  };
}

export interface EventDiscussionAuthorDTO {
  citizenId: string;
  username: string;
  displayName: string;
  suitColor: string;
  careerRank: string;
  level: number;
  department: EventDepartmentSummaryDTO;
}

export interface EventDiscussionMessageDTO {
  id: string;
  eventId: string;
  content: string;
  isAnnouncement: boolean;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
  citizen: EventDiscussionAuthorDTO;
}

export interface CreateEventObjectiveInput {
  title: string;
  description?: string | null;
  objectiveType: string;
  targetCount: number;
  sortOrder?: number;
}

export interface CreateEventInput {
  title: string;
  description: string;
  coverImageUrl?: string | null;
  category: EventCategory;
  status?: 'DRAFT' | 'SCHEDULED' | 'REGISTRATION_OPEN' | 'UPCOMING';
  startsAt: string;
  endsAt: string;
  registrationDeadline?: string | null;
  minParticipants?: number | null;
  maxParticipants?: number | null;
  participationRequirements?: string | null;
  xpReward?: number;
  ccReward?: number;
  hostCitizenId?: string | null;
  objectives: CreateEventObjectiveInput[];
}

// ---- Activity & Notifications (Phase 6 Extensions) ----

export type Phase6ActivityCategory =
  | 'ALL'
  | 'MISSIONS'
  | 'RECRUITMENT'
  | 'CONTRIBUTIONS'
  | 'PROJECTS'
  | 'ACHIEVEMENTS'
  | 'EVENTS';

export interface Phase6ActivityEventDTO extends ActivityEventDTO {
  civilizationEventId: string | null;
}

export interface Phase6ActivityPaginationDTO {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  nextCursor: string | null;
}

export type Phase6NotificationType =
  | 'REFERRAL_REGISTERED'
  | 'REFERRAL_VERIFIED'
  | 'REFERRAL_QUALIFIED'
  | 'RECRUITMENT_REWARD'
  | 'RECRUITMENT_ACHIEVEMENT'
  | 'RECRUITMENT_LEVEL_UP'
  | 'RECRUITMENT_LEADERBOARD'
  | 'SYSTEM'
  | 'EVENT_INVITATION'
  | 'EVENT_REGISTRATION'
  | 'EVENT_STARTING_SOON'
  | 'EVENT_STARTED'
  | 'EVENT_MILESTONE'
  | 'EVENT_COMPLETED'
  | 'DEPARTMENT_ANNOUNCEMENT'
  | 'COLONY_PROJECT_MILESTONE'
  | 'CIVILIZATION_ANNOUNCEMENT'
  | 'MISSION_UPDATE';

export interface Phase6NotificationDTO {
  id: string;
  type: Phase6NotificationType | string;
  title: string;
  message: string;
  actionUrl: string | null;
  metadata: unknown;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

// ---- Civilization Hub ----

export interface CivilizationProgressDTO {
  id: number;
  stage: number;
  stageName: string;
  developmentScore: number;
  totalContribution: number;
  completedProjects: number;
  completedMissions: number;
  updatedAt: string;
}

export interface CivilizationHubRecentContributionDTO {
  id: string;
  amount: number;
  contributionType: string;
  createdAt: string;
  citizen: {
    citizenId: string;
    displayName: string;
    avatarUrl: string | null;
    department: string | null;
  };
  project?: {
    projectCode: string;
    title: string;
  } | null;
  mission?: {
    missionCode: string;
    title: string;
  } | null;
}

export interface CivilizationHubDTO {
  totalCitizens: number;
  onlineCitizens: number;
  activeTodayCitizens: number;
  activeMissions: number;
  ongoingProjects: number;
  completedEventsCount?: number;
  upcomingEventsCount?: number;
  totalCollectiveContributions?: number;
  recentContributions?: CivilizationHubRecentContributionDTO[];
  upcomingEvents: CivilizationEventDTO[];
  liveEvents: CivilizationEventDTO[];
  recentActivity: Phase6ActivityEventDTO[];
  civilizationProgress: CivilizationProgressDTO | null;
}

// ---- Department Activity & Competition ----

export interface DepartmentCompetitionEntryDTO {
  id: string;
  name: string;
  slug: string;
  color: string;
  weeklyContributions: number;
  memberCount: number;
  onlineCount: number;
  rank: number;
}

export interface DepartmentCompetitionResponseDTO {
  departments: DepartmentCompetitionEntryDTO[];
}

export interface DepartmentUpcomingEventDTO {
  id: string;
  title: string;
  slug: string;
  description: string;
  coverImageUrl: string | null;
  category: EventCategory;
  status: EventStatus;
  startsAt: string;
  endsAt: string;
  registrationDeadline: string | null;
  maxParticipants: number | null;
  xpReward: number;
  ccReward: number;
  registrationsCount: number;
}

export interface DepartmentRecentAchievementDTO {
  id: string;
  slug: string;
  name: string;
  description: string;
  icon: string;
  rarity: string;
  category: string;
  conditionType: string;
  conditionTarget: number;
  unlockedAt: string;
  citizen: {
    citizenId: string;
    username: string;
    displayName: string;
    suitColor: string;
  };
}

export interface DepartmentActivityDTO {
  onlineCount: number;
  totalMembers: number;
  recentContributions: ContributionRecordDTO[];
  activeMissions: MissionDTO[];
  upcomingEvents: DepartmentUpcomingEventDTO[];
  recentAchievements: DepartmentRecentAchievementDTO[];
  weeklyContributionTotal: number;
}

// ---- SSE Real-Time Event Contracts ----

export type SseConnectionState = 'connected' | 'reconnecting' | 'offline';

export type SseEventType =
  | 'connected'
  | 'presence_update'
  | 'activity_feed'
  | 'notification'
  | 'project_progress'
  | 'project_milestone'
  | 'mission_update'
  | 'announcement'
  | 'objective_progress'
  | 'event_started'
  | 'event_completed'
  | 'event_message';

export interface SseConnectedPayload {
  clientId: string;
  citizenId: string;
  timestamp: string;
}

export interface SsePresenceUpdatePayload {
  citizenId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  suitColor: string;
  department: string | null;
  status: PublicPresenceStatus | 'AWAY' | string;
  onlineCount: number;
  timestamp: string;
}

export interface SseProjectProgressPayload {
  projectId: string;
  projectCode: string;
  title: string;
  districtId: string;
  currentProgress: number;
  targetProgress: number;
  percentage: number;
}

export interface SseProjectMilestonePayload {
  projectId: string;
  projectCode: string;
  title: string;
  districtId: string;
  milestone: number;
  currentProgress: number;
  targetProgress: number;
  percentage: number;
}

export interface SseMissionUpdatePayload {
  missionId: string;
  missionCode: string;
  title: string;
  citizenId: string;
}

export interface SseAnnouncementPayload {
  announcementId: string;
  title: string;
  category: string;
  isPinned: boolean;
  publishedAt: string;
}

export interface SseObjectiveProgressPayload {
  eventId: string;
  slug: string;
  objectiveId: string;
  currentCount: number;
  targetCount: number;
  progressPercent: number;
  isCompleted: boolean;
}

export interface SseEventLifecyclePayload {
  eventId: string;
  slug: string;
  title: string;
}

export interface SseEventMessagePayload {
  eventId: string;
  messageId: string;
  message: EventDiscussionMessageDTO;
}

export interface SseEventPayloads {
  connected: SseConnectedPayload;
  presence_update: SsePresenceUpdatePayload;
  activity_feed: Phase6ActivityEventDTO;
  notification: Phase6NotificationDTO;
  project_progress: SseProjectProgressPayload;
  project_milestone: SseProjectMilestonePayload;
  mission_update: SseMissionUpdatePayload;
  announcement: SseAnnouncementPayload;
  objective_progress: SseObjectiveProgressPayload;
  event_started: SseEventLifecyclePayload;
  event_completed: SseEventLifecyclePayload;
  event_message: SseEventMessagePayload;
}

export interface RealtimeStreamEvent<K extends SseEventType = SseEventType> {
  type: K;
  data: SseEventPayloads[K];
  receivedAt: string;
}
