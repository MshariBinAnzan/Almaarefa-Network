// ============================================================================
// SHARED TYPES FOR ALMAAREFA NETWORK
// Single Source of Truth for Frontend & Backend API Contracts
// ============================================================================

export type UserRole = 'STUDENT' | 'CLUB_LEADER' | 'FACULTY' | 'ADMIN';

export type ClassGroupStatus = 'ACTIVE' | 'ARCHIVED';

export type ClubStatus = 'ACTIVE' | 'SUSPENDED';

export type ClubRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type ClubJoinStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type PostType = 'GENERAL' | 'ACADEMIC' | 'CLUB_EVENT';

export type PostVisibility = 'PUBLIC' | 'CLASS_GROUP' | 'CLUB';

export type ModerationStatus = 'APPROVED' | 'PENDING' | 'REJECTED';

export type AttachmentType = 'IMAGE' | 'DOCUMENT';

export type ReactionType = 'LIKE' | 'HELPFUL' | 'CELEBRATE';

export type ReportStatus = 'PENDING' | 'RESOLVED' | 'DISMISSED';

export type ModerationActionType =
  | 'DELETE_POST'
  | 'APPROVE_POST'
  | 'DISMISS_REPORT'
  | 'KEEP_POST';

export type UploadCategory =
  | 'avatar'
  | 'attachment'
  | 'proposal'
  | 'club_logo'
  | 'event_banner'
  | 'club_chat';

// ============================================================================
// CORE DOMAIN ENTITIES
// ============================================================================

export interface User {
  userId: string;
  universityEmail: string;
  role: UserRole;
  emailVerified: boolean;
  isVerified: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface Profile {
  userId: string;
  departmentId?: string | null;
  departmentName?: string | null;
  studentId?: string | null;
  fullName: string;
  username: string;
  avatarUrl?: string | null;
  bio?: string | null;
  academicYear?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthUser {
  userId: string;
  universityEmail: string;
  email?: string; // Fallback normalization if backend returns 'email' on /auth/login
  role: UserRole;
  emailVerified?: boolean;
  isVerified: boolean;
  profile: {
    fullName: string;
    studentId?: string;
    username: string;
    avatarUrl?: string | null;
    departmentId?: string | null;
    departmentName?: string | null;
    departmentCode?: string | null;
    bio?: string | null;
  };
}

export interface LoginRequest {
  universityEmail: string;
  password: string;
}

export interface LoginResponseData {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: AuthUser;
}

export interface RegisterRequest {
  universityEmail: string;
  password: string;
  fullName: string;
  studentId: string;
  departmentId: string;
}

export interface RegisterResponseData {
  userId: string;
  universityEmail: string;
  role: UserRole;
  emailVerified: boolean;
  isVerified: boolean;
  requiresOtpVerification?: boolean;
  devOtpCode?: string;
  profile: {
    fullName: string;
    studentId: string;
    username: string;
  };
}

export interface Department {
  departmentId: string;
  name: string;
  code: string;
  description?: string | null;
  createdAt?: string;
}

export interface ProfileClubSummary {
  id: string;
  clubId: string;
  name: string;
  category?: string;
  memberRole?: string;
}

export interface PublicProfile {
  userId: string;
  universityEmail?: string;
  fullName: string;
  username: string;
  studentId?: string | null;
  avatarUrl?: string | null;
  bio?: string | null;
  academicYear?: number | null;
  role?: UserRole;
  departmentId?: string | null;
  departmentCode?: string | null;
  department?: {
    departmentId: string;
    name: string;
    code: string;
  } | null;
  majorUpdatedAt?: string | null;
  nextMajorChangeAt?: string | null;
  canChangeMajor?: boolean;
  clubs?: ProfileClubSummary[];
  isVerified: boolean;
  stats: {
    postsCount: number;
    followersCount: number;
    followingCount: number;
  };
  isFollowing?: boolean;
  isSelf?: boolean;
  joinedAt: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProfileSearchResult {
  userId: string;
  fullName: string;
  username: string;
  universityEmail: string;
  avatarUrl?: string | null;
  academicYear?: number | null;
  role: UserRole;
  isVerified: boolean;
  departmentCode?: string | null;
  department?: {
    departmentId: string;
    name: string;
    code: string;
  } | null;
  postsCount: number;
  followersCount: number;
}

export interface Course {
  courseId: string;
  departmentId: string;
  departmentName?: string;
  departmentCode?: string;
  courseCode: string;
  courseName: string;
  creditHours: number;
  createdAt?: string;
}

export interface ClassGroup {
  groupId: string;
  courseId: string;
  courseCode?: string;
  courseName?: string;
  title: string;
  semester: string;
  academicYear: number;
  description?: string | null;
  status: ClassGroupStatus;
  membersCount?: number;
  filesCount?: number;
  isMember?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ClassGroupMember {
  membershipId: string;
  groupId: string;
  userId: string;
  fullName: string;
  username: string;
  avatarUrl?: string | null;
  departmentCode?: string | null;
  isVerified: boolean;
  memberRole: string;
  joinedAt: string;
}

export interface ClubMember {
  membershipId: string;
  clubId: string;
  userId: string;
  fullName: string;
  username: string;
  avatarUrl?: string | null;
  departmentCode?: string | null;
  isVerified: boolean;
  memberRole: string;
  status: string;
  joinedAt: string;
}

export interface Club {
  clubId: string;
  name: string;
  category: string;
  description?: string | null;
  logoUrl?: string | null;
  status: ClubStatus;
  membersCount?: number;
  filesCount?: number;
  pendingRequestsCount?: number;
  isMember?: boolean;
  canManage?: boolean;
  isFollowing?: boolean;
  membershipStatus?: 'NONE' | 'PENDING' | 'ACTIVE';
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ClubCreationRequest {
  requestId: string;
  requestedBy: string;
  proposedName: string;
  category: string;
  description?: string | null;
  proposalFileUrl?: string | null;
  status: ClubRequestStatus;
  reviewedBy?: string | null;
  reviewNote?: string | null;
  submittedAt: string;
  reviewedAt?: string | null;
}

export interface ClubJoinRequest {
  requestId: string;
  clubId: string;
  userId: string;
  status: ClubJoinStatus;
  reviewedBy?: string | null;
  reviewNote?: string | null;
  submittedAt: string;
  reviewedAt?: string | null;
}

export interface PostAttachment {
  type: AttachmentType;
  url: string;
  name: string;
  mimeType?: string;
  sizeBytes?: number;
}

export interface CourseGroupFile {
  fileId: string;
  groupId: string;
  postId: string;
  fileName: string;
  fileUrl: string;
  mimeType: string;
  attachmentType: AttachmentType;
  sizeBytes: number;
  uploadedAt: string;
  uploader: {
    userId: string;
    fullName: string;
    username: string;
    avatarUrl?: string | null;
    departmentCode?: string | null;
  };
  postPreview?: string;
}

export interface ClubFile {
  fileId: string;
  clubId: string;
  postId?: string | null;
  chatMessageId?: string | null;
  uploadId?: string | null;
  source: 'POST' | 'CHAT';
  visibility: 'PUBLIC' | 'CLUB_PRIVATE';
  fileName: string;
  fileUrl: string;
  downloadUrl?: string;
  mimeType: string;
  attachmentType: AttachmentType;
  sizeBytes: number;
  uploadedAt: string;
  uploader: {
    userId: string;
    fullName: string;
    username: string;
    avatarUrl?: string | null;
    departmentCode?: string | null;
  };
  postPreview?: string;
}

export interface PostAuthor {
  userId: string;
  fullName: string;
  username: string;
  avatarUrl?: string | null;
  isVerified: boolean;
  departmentName?: string;
  departmentCode?: string | null;
}

export interface Post {
  postId: string;
  authorId?: string;
  author: PostAuthor;
  clubId?: string | null;
  classGroupId?: string | null;
  postType: PostType;
  content: string;
  attachments?: PostAttachment[];
  isBookmarked?: boolean;
  bookmarkedAt?: string;
  stats: {
    likesCount: number;
    commentsCount: number;
    hasLiked: boolean;
    hasBookmarked?: boolean;
  };
  moderationStatus?: ModerationStatus;
  createdAt: string;
  updatedAt?: string;
}

export interface ChatMessage {
  messageId: string;
  roomType: 'course' | 'club';
  roomId: string;
  senderId: string;
  sender: {
    userId: string;
    fullName: string;
    username: string;
    avatarUrl?: string | null;
    departmentCode?: string | null;
    role?: UserRole;
  };
  content: string;
  attachments?: (PostAttachment & {
    fileId?: string;
    uploadId?: string;
    visibility?: 'PUBLIC' | 'CLUB_PRIVATE';
  })[];
  createdAt: string;
}

export interface PostComment {
  commentId: string;
  postId: string;
  parentCommentId?: string | null;
  author: PostAuthor;
  content: string;
  replies?: PostComment[];
  createdAt: string;
  updatedAt: string;
}

export interface CampusEvent {
  eventId: string;
  clubId?: string | null;
  clubName?: string | null;
  clubLogoUrl?: string | null;
  classGroupId?: string | null;
  classGroupTitle?: string | null;
  createdBy?: string | null;
  club: {
    clubId: string;
    name: string;
    logoUrl?: string | null;
  } | null;
  title: string;
  description: string;
  location: string;
  startTime: string;
  endTime: string;
  goingCount: number;
  isGoing: boolean;
  createdAt?: string;
}

export interface PostReport {
  reportId: string;
  postId: string;
  reportedBy: string;
  reason: string;
  description?: string | null;
  status: ReportStatus;
  reviewedBy?: string | null;
  reviewNote?: string | null;
  reportedAt: string;
  reviewedAt?: string | null;
}

export interface AdminAuditLog {
  logId: string;
  adminId: string;
  adminName?: string;
  actionType: string;
  targetType: string;
  targetId?: string | null;
  actionDetails?: string | null;
  createdAt: string;
}

export interface NotificationItem {
  notificationId: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  referenceType?: string | null;
  referenceId?: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationPreferences {
  userId: string;
  emailNotifications: boolean;
  pushNotifications: boolean;
  threadReplies: boolean;
  clubEvents: boolean;
  campusAnnouncements: boolean;
  updatedAt: string;
}

// ============================================================================
// STANDARD API ENVELOPES
// ============================================================================

export interface PaginationMeta {
  page: number;
  limit: number;
  totalCount: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface ApiResponse<T> {
  success: true;
  message?: string;
  data: T;
  meta?: PaginationMeta;
}

export interface ApiErrorDetail {
  field: string;
  issue: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
  };
}
