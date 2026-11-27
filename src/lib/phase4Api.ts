import { apiClient, buildApiUrl } from './apiClient';
import type {
  ActivityEventDTO,
  CitizenProgressionDTO,
  CivilizationOverviewDTO,
  ColonyProjectDTO,
  ContributionRecordDTO,
  DepartmentOverviewDTO,
  DistrictDevelopmentDTO,
  LeaderboardEntryDTO,
  MissionDTO,
} from '../types/phase4';

export interface PaginationDTO {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export const phase4Api = {
  // ---- Missions ----
  listMissions(params?: {
    search?: string;
    category?: string;
    difficulty?: string;
    department?: string;
    districtId?: string;
    missionType?: string;
    status?: string;
    sort?: string;
    page?: number;
    limit?: number;
  }) {
    const search = new URLSearchParams();
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null && String(v).trim() !== '') {
          search.set(k, String(v));
        }
      }
    }
    const qs = search.toString();
    return apiClient.get<{ missions: MissionDTO[]; pagination: PaginationDTO }>(
      `/api/missions${qs ? `?${qs}` : ''}`
    );
  },

  getMyMissions() {
    return apiClient.get<{
      missions: MissionDTO[];
      stats: {
        activeCount: number;
        completedCount: number;
        abandonedCount: number;
        totalCollaborativePoints: number;
      };
    }>('/api/missions/my');
  },

  getMission(idOrCode: string) {
    return apiClient.get<{ mission: MissionDTO }>(
      `/api/missions/${encodeURIComponent(idOrCode)}`
    );
  },

  acceptMission(idOrCode: string) {
    return apiClient.post<{ mission: MissionDTO }>(
      `/api/missions/${encodeURIComponent(idOrCode)}/accept`
    );
  },

  abandonMission(idOrCode: string) {
    return apiClient.post<{ mission: MissionDTO }>(
      `/api/missions/${encodeURIComponent(idOrCode)}/abandon`
    );
  },

  toggleObjective(idOrCode: string, objectiveId: string, completed = true) {
    return apiClient.post<{ mission: MissionDTO }>(
      `/api/missions/${encodeURIComponent(idOrCode)}/progress`,
      { objectiveId, completed }
    );
  },

  submitMission(idOrCode: string, body: { summary: string; evidenceNotes?: string }) {
    return apiClient.post<{
      mission: MissionDTO;
      outcome: 'COMPLETED' | 'PENDING_REVIEW' | 'PROGRESS_LOGGED';
      rewardsGranted: { xp: number; cc: number };
      unlockedAchievements: Array<{ id: string; name: string }>;
    }>(`/api/missions/${encodeURIComponent(idOrCode)}/submit`, body);
  },

  // ---- Contributions & Progression ----
  getCitizenContributions(citizenId: string, page = 1, limit = 15) {
    return apiClient.get<{
      citizenId: string;
      summary: {
        totalContribution: number;
        missionsCompleted: number;
        structuresContributed: number;
        byDepartment: Array<{
          department: string;
          name: string;
          accentColor: string;
          amount: number;
          count: number;
        }>;
        byType: Array<{
          contributionType: string;
          amount: number;
          count: number;
        }>;
      };
      contributions: ContributionRecordDTO[];
      pagination: PaginationDTO;
    }>(
      `/api/contributions/citizen/${encodeURIComponent(citizenId)}?page=${page}&limit=${limit}`
    );
  },

  getCitizenProgression(citizenId: string) {
    return apiClient.get<CitizenProgressionDTO>(
      `/api/citizens/${encodeURIComponent(citizenId)}/progression`
    );
  },

  // ---- Projects & Civilization ----
  listProjects(params?: { districtId?: string; department?: string; status?: string }) {
    const search = new URLSearchParams();
    if (params?.districtId) search.set('districtId', params.districtId);
    if (params?.department) search.set('department', params.department);
    if (params?.status) search.set('status', params.status);
    const qs = search.toString();
    return apiClient.get<{ projects: ColonyProjectDTO[] }>(
      `/api/projects${qs ? `?${qs}` : ''}`
    );
  },

  contributeToProject(idOrCode: string, ccSpend: number, note?: string) {
    return apiClient.post<{
      project: ColonyProjectDTO;
      contributionAmount: number;
      ccSpent: number;
      xpEarned: number;
      ccBonus: number;
      completedProject: boolean;
      unlockedAchievements: Array<{ id: string; name: string }>;
    }>(`/api/projects/${encodeURIComponent(idOrCode)}/contribute`, {
      ccSpend,
      ...(note ? { note } : {}),
    });
  },

  getCivilizationOverview() {
    return apiClient.get<CivilizationOverviewDTO>('/api/civilization/overview');
  },

  getDistrictDevelopments() {
    return apiClient.get<{ districts: DistrictDevelopmentDTO[] }>(
      '/api/civilization/districts'
    );
  },

  // ---- Leaderboard ----
  getLeaderboard(params: {
    category: string;
    department?: string;
    page?: number;
    limit?: number;
  }) {
    const search = new URLSearchParams();
    search.set('category', params.category);
    if (params.department && params.department !== 'ALL') {
      search.set('department', params.department);
    }
    if (params.page) search.set('page', String(params.page));
    if (params.limit) search.set('limit', String(params.limit));
    return apiClient.get<{
      category: string;
      entries: LeaderboardEntryDTO[];
      pagination: PaginationDTO;
    }>(`/api/leaderboard?${search.toString()}`);
  },

  getDepartmentLeaderboard() {
    return apiClient.get<{
      departments: Array<{
        rank: number;
        slug: string;
        name: string;
        districtId: string;
        accentColor: string;
        developmentLevel: number;
        totalContribution: number;
        citizenCount: number;
        completedMissionsCount: number;
        projectCount: number;
        headCitizen: { citizenId: string; displayName: string } | null;
      }>;
    }>('/api/leaderboard/departments');
  },

  getDistrictLeaderboard() {
    return apiClient.get<{
      districts: Array<DistrictDevelopmentDTO & { rank: number }>;
    }>('/api/leaderboard/districts');
  },

  // ---- Departments ----
  getDepartmentOverviews() {
    return apiClient.get<{ overviews: DepartmentOverviewDTO[] }>(
      '/api/departments/overviews'
    );
  },

  // ---- Activity ----
  getActivity(params?: {
    page?: number;
    limit?: number;
    eventType?: string;
    districtId?: string;
    citizenId?: string;
  }) {
    const search = new URLSearchParams();
    if (params?.page) search.set('page', String(params.page));
    if (params?.limit) search.set('limit', String(params.limit));
    if (params?.eventType && params.eventType !== 'ALL') search.set('eventType', params.eventType);
    if (params?.districtId && params.districtId !== 'ALL') search.set('districtId', params.districtId);
    if (params?.citizenId) search.set('citizenId', params.citizenId);
    const qs = search.toString();
    return apiClient.get<{
      events: ActivityEventDTO[];
      pagination: PaginationDTO;
    }>(`/api/activity${qs ? `?${qs}` : ''}`);
  },

  getActivityStreamUrl() {
    return buildApiUrl('/api/activity/stream');
  },

  // ---- Admin ----
  getAdminOverview() {
    return apiClient.get<{
      pendingSubmissions: Array<{
        id: string;
        mission: { id: string; missionCode: string; title: string; difficulty: string };
        citizen: { citizenId: string; username: string; displayName: string };
        summary: string;
        evidenceNotes: string | null;
        contributedAmount: number;
        status: string;
        createdAt: string;
      }>;
      recentContributions: Array<{
        id: string;
        citizenId: string;
        citizenName: string;
        department: string;
        contributionType: string;
        amount: number;
        description: string;
        verificationStatus: 'VERIFIED' | 'PENDING' | 'DISPUTED' | 'REJECTED';
        missionCode: string | null;
        projectCode: string | null;
        createdAt: string;
      }>;
      recentRewards: Array<{
        id: string;
        citizenId: string;
        citizenName: string;
        transactionType: string;
        amount: number;
        balanceAfter: number;
        reason: string;
        createdAt: string;
      }>;
      auditLogs: Array<{
        id: string;
        actorEmail: string;
        action: string;
        targetType: string;
        targetId: string;
        details: unknown;
        createdAt: string;
      }>;
      departments: Array<{
        slug: string;
        name: string;
        districtId: string;
        developmentLevel: number;
        totalContribution: number;
        headCitizen: { citizenId: string; displayName: string } | null;
      }>;
      citizens: Array<{
        citizenId: string;
        username: string;
        displayName: string;
        department: string;
        careerRank: string;
        level: number;
        xp: number;
        colonyCredits: number;
        status: string;
        missionSuspended: boolean;
      }>;
      civilization: CivilizationOverviewDTO;
    }>('/api/admin/overview');
  },

  adminCreateMission(payload: Record<string, unknown>) {
    return apiClient.post<{ mission: MissionDTO }>('/api/admin/missions', payload);
  },

  adminUpdateMission(idOrCode: string, payload: Record<string, unknown>) {
    return apiClient.patch<{ mission: MissionDTO }>(
      `/api/admin/missions/${encodeURIComponent(idOrCode)}`,
      payload
    );
  },

  adminReviewSubmission(
    missionId: string,
    payload: { submissionId: string; decision: 'APPROVED' | 'REJECTED'; reviewNote?: string }
  ) {
    return apiClient.post<{ mission: MissionDTO; decision: string }>(
      `/api/admin/missions/${encodeURIComponent(missionId)}/review`,
      payload
    );
  },

  adminCreateProject(payload: Record<string, unknown>) {
    return apiClient.post<{ project: ColonyProjectDTO }>('/api/admin/projects', payload);
  },

  adminUpdateProject(idOrCode: string, payload: Record<string, unknown>) {
    return apiClient.patch<{ project: ColonyProjectDTO }>(
      `/api/admin/projects/${encodeURIComponent(idOrCode)}`,
      payload
    );
  },

  adminAssignDepartmentHead(slug: string, citizenId: string | null) {
    return apiClient.post(`/api/admin/departments/${encodeURIComponent(slug)}/head`, {
      citizenId,
    });
  },

  adminSuspendCitizenMissions(citizenId: string, suspended: boolean, reason: string) {
    return apiClient.post(
      `/api/admin/citizens/${encodeURIComponent(citizenId)}/suspend-missions`,
      { suspended, reason }
    );
  },

  adminReviewContribution(
    id: string,
    verificationStatus: 'VERIFIED' | 'DISPUTED' | 'REJECTED',
    reason?: string
  ) {
    return apiClient.post(`/api/admin/contributions/${encodeURIComponent(id)}/review`, {
      verificationStatus,
      ...(reason ? { reason } : {}),
    });
  },
};
