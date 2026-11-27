-- CreateEnum
CREATE TYPE "MissionCategory" AS ENUM ('EXPLORATION', 'ENGINEERING', 'BIOSCIENCE', 'RESEARCH', 'SECURITY', 'COMMUNICATIONS', 'COMMUNITY');

-- CreateEnum
CREATE TYPE "MissionType" AS ENUM ('INDIVIDUAL', 'COLLABORATIVE');

-- CreateEnum
CREATE TYPE "MissionDifficulty" AS ENUM ('EASY', 'MEDIUM', 'HARD', 'ELITE');

-- CreateEnum
CREATE TYPE "MissionStatus" AS ENUM ('UPCOMING', 'AVAILABLE', 'ACTIVE', 'COMPLETED', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ParticipationStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'ABANDONED', 'REJECTED', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "SubmissionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ContributionType" AS ENUM ('INFRASTRUCTURE', 'RESEARCH', 'EXPLORATION', 'ENERGY', 'AGRICULTURE', 'SECURITY', 'COMMUNICATIONS', 'COMMUNITY');

-- CreateEnum
CREATE TYPE "ContributionVerificationStatus" AS ENUM ('VERIFIED', 'PENDING', 'DISPUTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('UPCOMING', 'ACTIVE', 'COMPLETED', 'PAUSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RewardTransactionType" AS ENUM ('XP', 'COLONY_CREDITS');

-- CreateEnum
CREATE TYPE "ActivityEventType" AS ENUM ('CITIZEN_JOINED', 'MISSION_ACCEPTED', 'MISSION_COMPLETED', 'PROJECT_CONTRIBUTION', 'PROJECT_COMPLETED', 'ACHIEVEMENT_UNLOCKED', 'DEPARTMENT_MILESTONE', 'DISTRICT_UPGRADED', 'COLONY_STAGE_UPGRADED', 'DEPARTMENT_HEAD_ASSIGNED');

-- AlterTable
ALTER TABLE "Achievement" ADD COLUMN     "category" TEXT NOT NULL DEFAULT 'FOUNDING',
ADD COLUMN     "conditionTarget" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "conditionType" TEXT NOT NULL DEFAULT 'MANUAL';

-- AlterTable
ALTER TABLE "Citizen" ADD COLUMN     "missionSuspended" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "missionSuspendedUntil" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Department" ADD COLUMN     "developmentLevel" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "headCitizenId" TEXT,
ADD COLUMN     "totalContribution" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "MissionSequence" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "lastValue" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MissionSequence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Mission" (
    "id" TEXT NOT NULL,
    "missionCode" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" "MissionCategory" NOT NULL,
    "missionType" "MissionType" NOT NULL DEFAULT 'INDIVIDUAL',
    "difficulty" "MissionDifficulty" NOT NULL DEFAULT 'MEDIUM',
    "status" "MissionStatus" NOT NULL DEFAULT 'AVAILABLE',
    "departmentId" TEXT,
    "districtId" TEXT NOT NULL,
    "buildingId" TEXT,
    "xpReward" INTEGER NOT NULL,
    "ccReward" INTEGER NOT NULL,
    "requiredContribution" INTEGER NOT NULL DEFAULT 0,
    "currentContribution" INTEGER NOT NULL DEFAULT 0,
    "maxParticipants" INTEGER,
    "requiresReview" BOOLEAN NOT NULL DEFAULT false,
    "completionCondition" TEXT NOT NULL DEFAULT 'OBJECTIVES_COMPLETE',
    "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Mission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MissionObjective" (
    "id" TEXT NOT NULL,
    "missionId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "objectiveType" TEXT NOT NULL DEFAULT 'ACTION',
    "targetCount" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "MissionObjective_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MissionParticipation" (
    "id" TEXT NOT NULL,
    "missionId" TEXT NOT NULL,
    "citizenId" TEXT NOT NULL,
    "status" "ParticipationStatus" NOT NULL DEFAULT 'ACTIVE',
    "completedObjectiveIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "contributedAmount" INTEGER NOT NULL DEFAULT 0,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "abandonedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MissionParticipation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MissionSubmission" (
    "id" TEXT NOT NULL,
    "missionId" TEXT NOT NULL,
    "participationId" TEXT NOT NULL,
    "citizenId" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "evidenceNotes" TEXT,
    "contributedAmount" INTEGER NOT NULL DEFAULT 0,
    "status" "SubmissionStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedByUserId" TEXT,
    "reviewNote" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MissionSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ColonyProject" (
    "id" TEXT NOT NULL,
    "projectCode" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "districtId" TEXT NOT NULL,
    "buildingId" TEXT,
    "departmentId" TEXT NOT NULL,
    "contributionType" "ContributionType" NOT NULL DEFAULT 'INFRASTRUCTURE',
    "status" "ProjectStatus" NOT NULL DEFAULT 'ACTIVE',
    "requiredContribution" INTEGER NOT NULL,
    "currentContribution" INTEGER NOT NULL DEFAULT 0,
    "xpRewardPool" INTEGER NOT NULL DEFAULT 300,
    "ccRewardPool" INTEGER NOT NULL DEFAULT 150,
    "developmentBoost" INTEGER NOT NULL DEFAULT 1,
    "visualStateLabel" TEXT NOT NULL DEFAULT 'Construction Phase Active',
    "createdByUserId" TEXT,
    "completedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ColonyProject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectParticipation" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "citizenId" TEXT NOT NULL,
    "totalContributed" INTEGER NOT NULL DEFAULT 0,
    "rewardGranted" BOOLEAN NOT NULL DEFAULT false,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectParticipation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contribution" (
    "id" TEXT NOT NULL,
    "citizenId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "districtId" TEXT NOT NULL,
    "buildingId" TEXT,
    "contributionType" "ContributionType" NOT NULL,
    "sourceType" TEXT NOT NULL DEFAULT 'MISSION',
    "missionId" TEXT,
    "projectId" TEXT,
    "amount" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "verificationStatus" "ContributionVerificationStatus" NOT NULL DEFAULT 'VERIFIED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Contribution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardTransaction" (
    "id" TEXT NOT NULL,
    "citizenId" TEXT NOT NULL,
    "transactionType" "RewardTransactionType" NOT NULL,
    "amount" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "missionId" TEXT,
    "projectId" TEXT,
    "contributionId" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RewardTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DistrictDevelopment" (
    "districtId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "developmentLevel" INTEGER NOT NULL DEFAULT 1,
    "totalContribution" INTEGER NOT NULL DEFAULT 0,
    "completedProjectsCount" INTEGER NOT NULL DEFAULT 0,
    "activeProjectsCount" INTEGER NOT NULL DEFAULT 0,
    "infrastructureScore" INTEGER NOT NULL DEFAULT 100,
    "statusLabel" TEXT NOT NULL DEFAULT 'Nominal Baseline',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DistrictDevelopment_pkey" PRIMARY KEY ("districtId")
);

-- CreateTable
CREATE TABLE "CivilizationProgress" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "stage" INTEGER NOT NULL DEFAULT 1,
    "stageName" TEXT NOT NULL DEFAULT 'INITIAL SETTLEMENT',
    "developmentScore" INTEGER NOT NULL DEFAULT 0,
    "totalContribution" INTEGER NOT NULL DEFAULT 0,
    "completedProjects" INTEGER NOT NULL DEFAULT 0,
    "completedMissions" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CivilizationProgress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityEvent" (
    "id" TEXT NOT NULL,
    "eventType" "ActivityEventType" NOT NULL,
    "citizenId" TEXT,
    "missionId" TEXT,
    "projectId" TEXT,
    "departmentId" TEXT,
    "districtId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminAuditLog" (
    "id" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Mission_missionCode_key" ON "Mission"("missionCode");

-- CreateIndex
CREATE INDEX "Mission_status_idx" ON "Mission"("status");

-- CreateIndex
CREATE INDEX "Mission_category_idx" ON "Mission"("category");

-- CreateIndex
CREATE INDEX "Mission_difficulty_idx" ON "Mission"("difficulty");

-- CreateIndex
CREATE INDEX "Mission_departmentId_idx" ON "Mission"("departmentId");

-- CreateIndex
CREATE INDEX "Mission_districtId_idx" ON "Mission"("districtId");

-- CreateIndex
CREATE INDEX "Mission_expiresAt_idx" ON "Mission"("expiresAt");

-- CreateIndex
CREATE INDEX "MissionObjective_missionId_idx" ON "MissionObjective"("missionId");

-- CreateIndex
CREATE INDEX "MissionParticipation_citizenId_status_idx" ON "MissionParticipation"("citizenId", "status");

-- CreateIndex
CREATE INDEX "MissionParticipation_missionId_status_idx" ON "MissionParticipation"("missionId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "MissionParticipation_missionId_citizenId_key" ON "MissionParticipation"("missionId", "citizenId");

-- CreateIndex
CREATE INDEX "MissionSubmission_missionId_status_idx" ON "MissionSubmission"("missionId", "status");

-- CreateIndex
CREATE INDEX "MissionSubmission_citizenId_idx" ON "MissionSubmission"("citizenId");

-- CreateIndex
CREATE UNIQUE INDEX "ColonyProject_projectCode_key" ON "ColonyProject"("projectCode");

-- CreateIndex
CREATE INDEX "ColonyProject_districtId_status_idx" ON "ColonyProject"("districtId", "status");

-- CreateIndex
CREATE INDEX "ColonyProject_departmentId_idx" ON "ColonyProject"("departmentId");

-- CreateIndex
CREATE INDEX "ProjectParticipation_citizenId_idx" ON "ProjectParticipation"("citizenId");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectParticipation_projectId_citizenId_key" ON "ProjectParticipation"("projectId", "citizenId");

-- CreateIndex
CREATE INDEX "Contribution_citizenId_createdAt_idx" ON "Contribution"("citizenId", "createdAt");

-- CreateIndex
CREATE INDEX "Contribution_departmentId_idx" ON "Contribution"("departmentId");

-- CreateIndex
CREATE INDEX "Contribution_districtId_idx" ON "Contribution"("districtId");

-- CreateIndex
CREATE INDEX "Contribution_missionId_idx" ON "Contribution"("missionId");

-- CreateIndex
CREATE INDEX "Contribution_projectId_idx" ON "Contribution"("projectId");

-- CreateIndex
CREATE INDEX "Contribution_verificationStatus_idx" ON "Contribution"("verificationStatus");

-- CreateIndex
CREATE UNIQUE INDEX "RewardTransaction_idempotencyKey_key" ON "RewardTransaction"("idempotencyKey");

-- CreateIndex
CREATE INDEX "RewardTransaction_citizenId_createdAt_idx" ON "RewardTransaction"("citizenId", "createdAt");

-- CreateIndex
CREATE INDEX "RewardTransaction_missionId_idx" ON "RewardTransaction"("missionId");

-- CreateIndex
CREATE INDEX "RewardTransaction_projectId_idx" ON "RewardTransaction"("projectId");

-- CreateIndex
CREATE INDEX "ActivityEvent_createdAt_idx" ON "ActivityEvent"("createdAt");

-- CreateIndex
CREATE INDEX "ActivityEvent_eventType_idx" ON "ActivityEvent"("eventType");

-- CreateIndex
CREATE INDEX "ActivityEvent_districtId_idx" ON "ActivityEvent"("districtId");

-- CreateIndex
CREATE INDEX "ActivityEvent_citizenId_idx" ON "ActivityEvent"("citizenId");

-- CreateIndex
CREATE INDEX "AdminAuditLog_createdAt_idx" ON "AdminAuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "AdminAuditLog_actorUserId_idx" ON "AdminAuditLog"("actorUserId");

-- CreateIndex
CREATE INDEX "AdminAuditLog_targetType_targetId_idx" ON "AdminAuditLog"("targetType", "targetId");

-- CreateIndex
CREATE INDEX "Citizen_xp_idx" ON "Citizen"("xp");

-- CreateIndex
CREATE INDEX "Citizen_totalContribution_idx" ON "Citizen"("totalContribution");

-- CreateIndex
CREATE INDEX "Citizen_missionsCompleted_idx" ON "Citizen"("missionsCompleted");

-- CreateIndex
CREATE UNIQUE INDEX "Department_headCitizenId_key" ON "Department"("headCitizenId");

-- AddForeignKey
ALTER TABLE "Department" ADD CONSTRAINT "Department_headCitizenId_fkey" FOREIGN KEY ("headCitizenId") REFERENCES "Citizen"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mission" ADD CONSTRAINT "Mission_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mission" ADD CONSTRAINT "Mission_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissionObjective" ADD CONSTRAINT "MissionObjective_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "Mission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissionParticipation" ADD CONSTRAINT "MissionParticipation_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "Mission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissionParticipation" ADD CONSTRAINT "MissionParticipation_citizenId_fkey" FOREIGN KEY ("citizenId") REFERENCES "Citizen"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissionSubmission" ADD CONSTRAINT "MissionSubmission_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "Mission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissionSubmission" ADD CONSTRAINT "MissionSubmission_participationId_fkey" FOREIGN KEY ("participationId") REFERENCES "MissionParticipation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissionSubmission" ADD CONSTRAINT "MissionSubmission_citizenId_fkey" FOREIGN KEY ("citizenId") REFERENCES "Citizen"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissionSubmission" ADD CONSTRAINT "MissionSubmission_reviewedByUserId_fkey" FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ColonyProject" ADD CONSTRAINT "ColonyProject_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ColonyProject" ADD CONSTRAINT "ColonyProject_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectParticipation" ADD CONSTRAINT "ProjectParticipation_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ColonyProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectParticipation" ADD CONSTRAINT "ProjectParticipation_citizenId_fkey" FOREIGN KEY ("citizenId") REFERENCES "Citizen"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contribution" ADD CONSTRAINT "Contribution_citizenId_fkey" FOREIGN KEY ("citizenId") REFERENCES "Citizen"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contribution" ADD CONSTRAINT "Contribution_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contribution" ADD CONSTRAINT "Contribution_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contribution" ADD CONSTRAINT "Contribution_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "Mission"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contribution" ADD CONSTRAINT "Contribution_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ColonyProject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardTransaction" ADD CONSTRAINT "RewardTransaction_citizenId_fkey" FOREIGN KEY ("citizenId") REFERENCES "Citizen"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardTransaction" ADD CONSTRAINT "RewardTransaction_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "Mission"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardTransaction" ADD CONSTRAINT "RewardTransaction_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ColonyProject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardTransaction" ADD CONSTRAINT "RewardTransaction_contributionId_fkey" FOREIGN KEY ("contributionId") REFERENCES "Contribution"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardTransaction" ADD CONSTRAINT "RewardTransaction_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityEvent" ADD CONSTRAINT "ActivityEvent_citizenId_fkey" FOREIGN KEY ("citizenId") REFERENCES "Citizen"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityEvent" ADD CONSTRAINT "ActivityEvent_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "Mission"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityEvent" ADD CONSTRAINT "ActivityEvent_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ColonyProject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityEvent" ADD CONSTRAINT "ActivityEvent_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminAuditLog" ADD CONSTRAINT "AdminAuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

