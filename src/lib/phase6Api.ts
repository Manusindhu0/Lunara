import { apiClient, buildApiUrl } from './apiClient';
import type { PaginationDTO } from './phase4Api';
import type {
  AnnouncementDTO,
  CivilizationEventDetailDTO,
  CivilizationEventDTO,
  CivilizationHubDTO,
  CreateAnnouncementInput,
  CreateEventInput,
  DepartmentActivityDTO,
  DepartmentCompetitionResponseDTO,
  EventCategory,
  EventDiscussionMessageDTO,
  EventLeaderboardResponseDTO,
  EventRegistrationDTO,
  EventResultsDTO,
  EventStatus,
  OnlinePresenceResponseDTO,
  Phase6ActivityCategory,
  Phase6ActivityEventDTO,
  Phase6ActivityPaginationDTO,
  PresenceHeartbeatResponseDTO,
  PublicPresenceCitizenDTO,
  SubmitEventContributionInput,
  SubmitEventContributionResponseDTO,
  UpdateAnnouncementInput,
} from '../types/phase6';

function buildQuery(params?: Record<string, unknown>): string {
  if (!params) return '';
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

export const phase6Api = {
  // ---- SSE ----
  getSseStreamUrl(): string {
    return buildApiUrl('/api/sse/stream');
  },

  getSseOnlineCount() {
    return apiClient.get<{ count: number }>('/api/sse/online-count');
  },

  // ---- Presence ----
  getOnlinePresence(params?: { departmentId?: string; department?: string; limit?: number }) {
    return apiClient.get<OnlinePresenceResponseDTO>(
      `/api/presence/online${buildQuery(params)}`
    );
  },

  sendPresenceHeartbeat() {
    return apiClient.post<PresenceHeartbeatResponseDTO>('/api/presence/heartbeat');
  },

  getCitizenPresence(citizenId: string) {
    return apiClient.get<{ presence: PublicPresenceCitizenDTO }>(
      `/api/presence/citizen/${encodeURIComponent(citizenId)}`
    );
  },

  // ---- Announcements ----
  listAnnouncements(params?: {
    includeExpired?: boolean;
    includeDrafts?: boolean;
    category?: string;
    page?: number;
    limit?: number;
  }) {
    return apiClient.get<{
      announcements: AnnouncementDTO[];
      pagination: PaginationDTO;
    }>(`/api/announcements${buildQuery(params)}`);
  },

  getAnnouncement(id: string) {
    return apiClient.get<{ announcement: AnnouncementDTO }>(
      `/api/announcements/${encodeURIComponent(id)}`
    );
  },

  adminCreateAnnouncement(input: CreateAnnouncementInput) {
    return apiClient.post<{ announcement: AnnouncementDTO }>('/api/announcements', input);
  },

  adminUpdateAnnouncement(id: string, input: UpdateAnnouncementInput) {
    return apiClient.patch<{ announcement: AnnouncementDTO }>(
      `/api/announcements/${encodeURIComponent(id)}`,
      input
    );
  },

  adminPublishAnnouncement(id: string) {
    return apiClient.patch<{ announcement: AnnouncementDTO }>(
      `/api/announcements/${encodeURIComponent(id)}/publish`
    );
  },

  adminDeleteAnnouncement(id: string) {
    return apiClient.delete<{ ok: boolean }>(
      `/api/announcements/${encodeURIComponent(id)}`
    );
  },

  // ---- Departments Activity & Competition ----
  getDepartmentCompetition() {
    return apiClient.get<DepartmentCompetitionResponseDTO>('/api/departments/competition');
  },

  getDepartmentActivity(slug: string) {
    return apiClient.get<{ activity: DepartmentActivityDTO }>(
      `/api/departments/${encodeURIComponent(slug)}/activity`
    );
  },

  // ---- Civilization Hub & Events ----
  getCivilizationHub() {
    return apiClient.get<CivilizationHubDTO>('/api/events/hub');
  },

  listEvents(params?: {
    status?: EventStatus | 'ALL';
    category?: EventCategory | 'ALL';
    search?: string;
    page?: number;
    limit?: number;
    upcoming?: boolean;
    past?: boolean;
    mine?: boolean;
    from?: string;
    to?: string;
  }) {
    return apiClient.get<{
      events: CivilizationEventDTO[];
      pagination: PaginationDTO;
    }>(`/api/events${buildQuery(params)}`);
  },

  getEvent(idOrSlug: string) {
    return apiClient.get<{ event: CivilizationEventDetailDTO }>(
      `/api/events/${encodeURIComponent(idOrSlug)}`
    );
  },

  adminCreateEvent(input: CreateEventInput) {
    return apiClient.post<{ event: CivilizationEventDetailDTO }>('/api/events', input);
  },

  adminUpdateEventStatus(idOrSlug: string, status: EventStatus, reason?: string) {
    return apiClient.patch<{ event: CivilizationEventDetailDTO }>(
      `/api/events/${encodeURIComponent(idOrSlug)}/status`,
      { status, ...(reason ? { reason } : {}) }
    );
  },

  registerForEvent(idOrSlug: string) {
    return apiClient.post<{
      registration: EventRegistrationDTO;
      waitlisted: boolean;
    }>(`/api/events/${encodeURIComponent(idOrSlug)}/register`);
  },

  cancelEventRegistration(idOrSlug: string) {
    return apiClient.delete<{
      cancelled: boolean;
      promotedCitizenId: string | null;
    }>(`/api/events/${encodeURIComponent(idOrSlug)}/register`);
  },

  submitEventContribution(idOrSlug: string, input: SubmitEventContributionInput) {
    return apiClient.post<SubmitEventContributionResponseDTO>(
      `/api/events/${encodeURIComponent(idOrSlug)}/contribute`,
      input
    );
  },

  getEventLeaderboard(idOrSlug: string) {
    return apiClient.get<EventLeaderboardResponseDTO>(
      `/api/events/${encodeURIComponent(idOrSlug)}/leaderboard`
    );
  },

  getEventResults(idOrSlug: string) {
    return apiClient.get<EventResultsDTO>(
      `/api/events/${encodeURIComponent(idOrSlug)}/results`
    );
  },

  getEventDiscussion(idOrSlug: string, params?: { page?: number; limit?: number }) {
    return apiClient.get<{
      messages: EventDiscussionMessageDTO[];
      pagination: PaginationDTO;
    }>(`/api/events/${encodeURIComponent(idOrSlug)}/discussion${buildQuery(params)}`);
  },

  postEventDiscussionMessage(idOrSlug: string, content: string) {
    return apiClient.post<{ message: EventDiscussionMessageDTO }>(
      `/api/events/${encodeURIComponent(idOrSlug)}/discussion`,
      { content }
    );
  },

  // ---- Phase 6 Activity Feed (with category + cursor pagination) ----
  getActivity(params?: {
    page?: number;
    limit?: number;
    cursor?: string;
    category?: Phase6ActivityCategory;
    eventType?: string;
    districtId?: string;
    citizenId?: string;
  }) {
    const query = buildQuery({
      page: params?.page,
      limit: params?.limit,
      cursor: params?.cursor,
      category: params?.category && params.category !== 'ALL' ? params.category : undefined,
      eventType: params?.eventType && params.eventType !== 'ALL' ? params.eventType : undefined,
      districtId: params?.districtId && params.districtId !== 'ALL' ? params.districtId : undefined,
      citizenId: params?.citizenId,
    });
    return apiClient.get<{
      events: Phase6ActivityEventDTO[];
      pagination: Phase6ActivityPaginationDTO;
    }>(`/api/activity${query}`);
  },
};

export default phase6Api;
