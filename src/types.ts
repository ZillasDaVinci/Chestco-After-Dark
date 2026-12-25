export type ArchiveCategory =
  | 'Haunted Buildings'
  | 'Haunted Locations'
  | 'Dark Historical Sites'
  | 'Urban Legends'
  | 'Paranormal Encounters'
  | 'Cryptids & Unexplained'
  | 'Debunked Legends';

export type ResearchClassification =
  | 'Historically Documented'
  | 'Published Folklore'
  | 'Attributed Paranormal Report'
  | 'Community Submission'
  | 'Disputed'
  | 'Debunked'
  | 'Research Pending';

export type AccessStatus =
  | 'Public'
  | 'Private Property'
  | 'Restricted'
  | 'Demolished'
  | 'Closed'
  | 'By Appointment'
  | 'Unknown';

export type WorkflowStage =
  | 'Discovered'
  | 'Researching'
  | 'Source Review'
  | 'Editorial Review'
  | 'Published';

export interface ArchivalSource {
  id: string;
  title: string;
  author?: string;
  publisher: string;
  publicationDate?: string;
  url?: string;
  archiveId?: string;
  pageNumber?: string;
  dateAccessed: string;
  sourceClassification:
    | 'Primary Historical Record'
    | 'Government / NRHP'
    | 'Historical Society Archive'
    | 'Newspaper / Periodical'
    | 'Published Folklore'
    | 'Academic / Forensic'
    | 'Oral Tradition / Lead';
  claimsSupported: string;
  licensing?: string;
}

export interface TimelineEntry {
  year: string;
  title: string;
  description: string;
  type: 'Historical Event' | 'Construction' | 'Legend Recorded' | 'Reported Sighting' | 'Preservation';
}

export interface MediaRecord {
  id: string;
  title: string;
  date?: string;
  photographer?: string;
  sourceInstitution: string;
  archiveId?: string;
  licensingStatus: 'Public Domain' | 'Rights Reserved — Citation Only' | 'Licensed — Verified' | 'Pending Archival Acquisition';
  imageUrl?: string;
  sourceUrl?: string;
  notes: string;
  type: 'Historical Photograph' | 'Document Scan' | 'Historical Map' | 'Modern Reference';
}

export interface ReportedAccount {
  summary: string;
  period: string;
  attribution: string;
  evidenceType: string;
}

export interface CaseFile {
  id: string;
  caseNumber: string; // e.g., CADA-0001
  title: string;
  alternateNames?: string[];
  municipality: string;
  historicVillage?: string;
  countyBoundaryNote?: string;
  category: ArchiveCategory;
  subcategory: string;
  historicalPeriod: string;
  earliestDocumentedAccount?: string;
  currentStatus: string;
  accessStatus: AccessStatus;
  accessNote: string;
  classifications: ResearchClassification[];
  workflowStage: WorkflowStage;
  dateAdded: string;
  dateLastReviewed: string;
  featured?: boolean;
  coordinates?: {
    lat: number;
    lng: number;
    approximate?: boolean;
  };
  summary: string;
  historicalRecord: {
    constructionDate?: string;
    originalPurpose: string;
    formerOwners?: string;
    significance: string;
    documentedEvents: string[];
    architecture?: string;
    currentCondition: string;
    figures?: string[];
  };
  legend: {
    overview: string;
    earliestPublished?: string;
    variations?: string[];
    evolution?: string;
  };
  reportedActivity: ReportedAccount[];
  factVsFolklore: {
    historicalFact: string[];
    documentedFolklore: string[];
    reportedExperience: string[];
    disputedClaim: string[];
    unknown: string[];
  };
  alternativeExplanations: string[];
  timeline: TimelineEntry[];
  media: MediaRecord[];
  sources: ArchivalSource[];
  coverImage?: string;
  coverCaption?: string;
  tiktokUrl?: string;
  relatedCaseIds?: string[];
}

export interface NewspaperRecord {
  id: string;
  title: string;
  publication: string;
  year: number;
  dateLabel: string;
  caseIds: string[];
  accessType: 'Open Archive' | 'Subscription / Library Access' | 'Print Archive Citation';
  copyrightNote: string;
  summary: string;
  excerptOrTranscription?: string;
  isMachineOcr?: boolean;
  sourceUrl?: string;
  archiveLocation: string;
}

export interface TikTokVideoItem {
  id: string;
  title: string;
  videoUrl: string;
  embedId?: string;
  series?: string;
  caseId: string;
  caseNumber: string;
  caption: string;
  publishedDate: string;
}

export interface CommunitySubmission {
  id?: string;
  locationName: string;
  municipality: string;
  encounterDate?: string;
  encounterTime?: string;
  description: string;
  witnessName?: string;
  anonymousPublic: boolean;
  referenceNotes?: string;
  mediaNotes?: string;
  permissionToPublish: boolean;
  status: 'Pending' | 'Needs Info' | 'Approved' | 'Rejected';
  adminNotes?: string;
  submitterUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ResearchDraft {
  id?: string;
  candidateName: string;
  municipality: string;
  stage: 'Discovered' | 'Researching' | 'Source Review' | 'Editorial Review';
  summary: string;
  flags?: string[];
  flagsCount?: number;
  citations?: Array<{ url: string; title?: string }>;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CorrectionReport {
  id?: string;
  caseId: string;
  caseTitle?: string;
  message: string;
  sourceReference?: string;
  status: 'Open' | 'Resolved' | 'Dismissed';
  submitterUid: string;
  createdAt?: unknown;
}

export interface SavedCaseEntry {
  caseId: string;
  caseNumber: string;
  title: string;
  municipality?: string;
  collectionName: string;
  userId: string;
  createdAt?: unknown;
}

export interface UserProfileData {
  displayName?: string;
  username?: string;
  avatarUrl?: string;
  contactEmail?: string;
  phoneNumber?: string;
  notificationsEnrolled?: boolean;
}

export type NavTab = 'home' | 'archive' | 'map' | 'submit' | 'profile';
export type SubView =
  | null
  | 'case-detail'
  | 'newspapers'
  | 'gallery'
  | 'archivist'
  | 'admin'
  | 'tiktok'
  | 'municipalities'
  | 'community'
  | 'chat'
  | 'interactive'
  | 'podcast'
  | 'live-feeds';
