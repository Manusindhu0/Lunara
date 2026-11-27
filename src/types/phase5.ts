export interface PublicReferrerCardDTO {
  citizenId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  suitColor: string;
  department: string;
  departmentName: string;
  districtId: string;
  recruitmentLevel: number;
  recruitmentTitle: string;
}

export interface ReferralResolveResponse {
  valid: boolean;
  code: string;
  referrer: PublicReferrerCardDTO | null;
  reason?: string;
}

export interface RecruitmentLevelDTO {
  level: number;
  title: string;
  minQualified: number;
  badgeIcon: string;
  unlocked: boolean;
}

export interface RecruitmentMilestoneDTO {
  key: string;
  targetCount: number;
  xp: number;
  cc: number;
  title: string;
  achievementSlug: string;
  description: string;
  unlocked: boolean;
  claimedAt: string | null;
  progressPercent: number;
}

export interface RecruitmentDashboardDTO {
  identity: {
    citizenId: string;
    username: string;
    displayName: string;
    referralCode: string;
    referralUrl: string;
    invitationMessage: string;
    attributionWindowDays: number;
    recruitmentLevel: number;
    recruitmentTitle: string;
    nextLevel: {
      level: number;
      title: string;
      minQualified: number;
      remaining: number;
    } | null;
  };
  overview: {
    totalInvitationsTracked: number;
    totalVisits: number;
    uniqueVisits: number;
    totalRegistrations: number;
    verificationPending: number;
    verifiedRecruits: number;
    qualifiedReferrals: number;
    successfulRecruitments: number;
    rejectedReferrals: number;
    heldForReview: number;
    pendingRewards: number;
    conversionRate: number;
    recruitmentXp: number;
    recruitmentCc: number;
    baseRewardPerRecruit: { xp: number; cc: number };
  };
  funnel: Array<{ stage: string; count: number }>;
  statusDistribution: Array<{ status: string; count: number }>;
  timeline: Array<{
    date: string;
    visits: number;
    registrations: number;
    qualified: number;
  }>;
  levels: RecruitmentLevelDTO[];
  milestones: RecruitmentMilestoneDTO[];
  recentActivity: Array<{
    id: string;
    referralId: string;
    previousStatus: string | null;
    newStatus: string;
    reason: string;
    createdAt: string;
    recruitPublic: {
      citizenId: string;
      username: string;
      displayName: string;
    } | null;
  }>;
}

export type ReferralStatusFilter =
  | 'ALL'
  | 'REGISTERED'
  | 'VERIFICATION_PENDING'
  | 'QUALIFIED'
  | 'REWARDED'
  | 'REJECTED';

export interface RecruitEntryDTO {
  id: string;
  status: Exclude<ReferralStatusFilter, 'ALL'>;
  rewardStatus: string;
  isSuspicious: boolean;
  attributionSource: string;
  registeredAt: string;
  emailVerified: boolean;
  eligibilityVerified: boolean;
  qualifiedAt: string | null;
  rewardedAt: string | null;
  expiresAt: string;
  citizen: {
    citizenId: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
    suitColor: string;
    districtId: string;
    department: string;
    departmentName: string;
    departmentAccent: string;
    profession: string;
    joinedAt: string;
  } | null;
}

export interface RecruitmentLeaderboardEntryDTO {
  rank: number;
  citizenId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  suitColor: string;
  department: string;
  departmentName: string;
  departmentAccent: string;
  qualifiedRecruits: number;
  totalQualifiedRecruits?: number;
  recruitmentXp: number;
  recruitmentLevel: number;
  recruitmentTitle: string;
}

export interface NotificationDTO {
  id: string;
  type:
    | 'REFERRAL_REGISTERED'
    | 'REFERRAL_VERIFIED'
    | 'REFERRAL_QUALIFIED'
    | 'RECRUITMENT_REWARD'
    | 'RECRUITMENT_ACHIEVEMENT'
    | 'RECRUITMENT_LEVEL_UP'
    | 'RECRUITMENT_LEADERBOARD'
    | 'SYSTEM';
  title: string;
  message: string;
  actionUrl: string | null;
  metadata: unknown;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface HeldReferralAdminDTO {
  id: string;
  referralCode: string;
  status: string;
  rewardStatus: string;
  isSuspicious: boolean;
  fraudFlags: string[];
  createdAt: string;
  qualifiedAt: string | null;
  rejectedAt: string | null;
  rejectionReason: string | null;
  referrer: {
    citizenId: string;
    displayName: string;
    avatarUrl: string | null;
    department: string | null;
  };
  referred: {
    email: string;
    citizenId: string | null;
    displayName: string | null;
    department: string | null;
  } | null;
}
