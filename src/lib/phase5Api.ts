import { apiClient } from './apiClient';
import type {
  HeldReferralAdminDTO,
  NotificationDTO,
  RecruitEntryDTO,
  RecruitmentDashboardDTO,
  RecruitmentLeaderboardEntryDTO,
  ReferralResolveResponse,
  ReferralStatusFilter,
} from '../types/phase5';

export const phase5Api = {
  resolveReferralCode(code: string) {
    return apiClient.get<ReferralResolveResponse>(
      `/api/referrals/resolve/${encodeURIComponent(code.trim().toUpperCase())}`
    );
  },

  trackReferralVisit(code: string, landingPath?: string) {
    return apiClient.post<ReferralResolveResponse & { expiresAt?: string }>(
      '/api/referrals/visit',
      { code: code.trim().toUpperCase(), landingPath }
    );
  },

  getMyRecruitmentDashboard() {
    return apiClient.get<RecruitmentDashboardDTO>('/api/referrals/me');
  },

  getMyRecruits(params?: { status?: ReferralStatusFilter; page?: number; limit?: number }) {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return apiClient.get<{
      recruits: RecruitEntryDTO[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(`/api/referrals/recruits${q ? `?${q}` : ''}`);
  },

  getRecruitmentLeaderboard(params?: {
    period?: 'all' | 'monthly' | 'weekly';
    page?: number;
    limit?: number;
  }) {
    const qs = new URLSearchParams();
    if (params?.period) qs.set('period', params.period);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return apiClient.get<{
      period: 'all' | 'monthly' | 'weekly';
      entries: RecruitmentLeaderboardEntryDTO[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(`/api/leaderboard/recruitment${q ? `?${q}` : ''}`);
  },

  listNotifications(params?: {
    page?: number;
    limit?: number;
    filter?: 'ALL' | 'RECRUITMENT';
  }) {
    const qs = new URLSearchParams();
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    if (params?.filter) qs.set('filter', params.filter);
    const q = qs.toString();
    return apiClient.get<{
      notifications: NotificationDTO[];
      unreadCount: number;
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(`/api/notifications${q ? `?${q}` : ''}`);
  },

  markNotificationRead(notificationId: string) {
    return apiClient.patch<{ notification: NotificationDTO }>(
      `/api/notifications/${encodeURIComponent(notificationId)}/read`
    );
  },

  markAllNotificationsRead() {
    return apiClient.post<{ updatedCount: number }>('/api/notifications/read-all');
  },

  // ── Admin ──────────────────────────────────────────────────────────────────

  adminListHeldReferrals(params?: {
    page?: number;
    limit?: number;
    statusFilter?: 'HELD' | 'ALL_SUSPICIOUS';
  }) {
    const qs = new URLSearchParams();
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    if (params?.statusFilter) qs.set('statusFilter', params.statusFilter);
    const q = qs.toString();
    return apiClient.get<{
      referrals: HeldReferralAdminDTO[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(`/api/referrals/admin/held${q ? `?${q}` : ''}`);
  },

  adminReviewReferral(
    referralId: string,
    input: { decision: 'APPROVE' | 'REJECT'; reason: string }
  ) {
    return apiClient.post<{ referralId: string; status: string }>(
      `/api/referrals/${encodeURIComponent(referralId)}/review`,
      input
    );
  },
};
