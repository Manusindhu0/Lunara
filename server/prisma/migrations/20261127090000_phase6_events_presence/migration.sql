-- CreateEnum
CREATE TYPE "EventCategory" AS ENUM ('EXPLORATION', 'ENGINEERING', 'BIOSCIENCE', 'RESEARCH', 'SECURITY', 'COMMUNICATIONS', 'COMMUNITY', 'CIVILIZATION');

-- CreateEnum
CREATE TYPE "EventStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'REGISTRATION_OPEN', 'UPCOMING', 'LIVE', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RegistrationStatus" AS ENUM ('REGISTERED', 'WAITLISTED', 'CANCELLED', 'ATTENDED');

-- CreateEnum
CREATE TYPE "ContributionValidationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "PresenceStatus" AS ENUM ('ONLINE', 'AWAY', 'OFFLINE');

-- AlterTable
ALTER TABLE "ActivityEvent" ADD COLUMN IF NOT EXISTS "civilizationEventId" TEXT;

-- CreateTable
CREATE TABLE "CivilizationEvent" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "coverImageUrl" TEXT,
    "category" "EventCategory" NOT NULL,
    "hostCitizenId" TEXT,
    "status" "EventStatus" NOT NULL DEFAULT 'DRAFT',
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "registrationDeadline" TIMESTAMP(3),
    "minParticipants" INTEGER,
    "maxParticipants" INTEGER,
    "participationRequirements" TEXT,
    "xpReward" INTEGER NOT NULL DEFAULT 0,
    "ccReward" INTEGER NOT NULL DEFAULT 0,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CivilizationEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventObjective" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "objectiveType" TEXT NOT NULL,
    "targetCount" INTEGER NOT NULL,
    "currentCount" INTEGER NOT NULL DEFAULT 0,
    "isCompleted" BOOLEAN NOT NULL DEFAULT false,
    "completedAt" TIMESTAMP(3),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "EventObjective_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventRegistration" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "citizenId" TEXT NOT NULL,
    "status" "RegistrationStatus" NOT NULL DEFAULT 'REGISTERED',
    "registeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMP(3),

    CONSTRAINT "EventRegistration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventContribution" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "objectiveId" TEXT NOT NULL,
    "citizenId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "contributionType" TEXT NOT NULL,
    "validationStatus" "ContributionValidationStatus" NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventContribution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventReward" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "citizenId" TEXT NOT NULL,
    "rewardType" TEXT NOT NULL,
    "xpAmount" INTEGER NOT NULL DEFAULT 0,
    "ccAmount" INTEGER NOT NULL DEFAULT 0,
    "achievementSlug" TEXT,
    "reason" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "idempotencyKey" TEXT NOT NULL,

    CONSTRAINT "EventReward_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CitizenPresence" (
    "id" TEXT NOT NULL,
    "citizenId" TEXT NOT NULL,
    "status" "PresenceStatus" NOT NULL DEFAULT 'OFFLINE',
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sessionCount" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CitizenPresence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CivilizationAnnouncement" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'GENERAL',
    "isPinned" BOOLEAN NOT NULL DEFAULT false,
    "publishedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "authorUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CivilizationAnnouncement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventDiscussionMessage" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "citizenId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "isAnnouncement" BOOLEAN NOT NULL DEFAULT false,
    "isPinned" BOOLEAN NOT NULL DEFAULT false,
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventDiscussionMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CivilizationEvent_slug_key" ON "CivilizationEvent"("slug");

-- CreateIndex
CREATE INDEX "CivilizationEvent_status_idx" ON "CivilizationEvent"("status");

-- CreateIndex
CREATE INDEX "CivilizationEvent_category_idx" ON "CivilizationEvent"("category");

-- CreateIndex
CREATE INDEX "CivilizationEvent_startsAt_idx" ON "CivilizationEvent"("startsAt");

-- CreateIndex
CREATE INDEX "EventObjective_eventId_idx" ON "EventObjective"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "EventRegistration_eventId_citizenId_key" ON "EventRegistration"("eventId", "citizenId");

-- CreateIndex
CREATE INDEX "EventContribution_eventId_citizenId_idx" ON "EventContribution"("eventId", "citizenId");

-- CreateIndex
CREATE INDEX "EventContribution_objectiveId_idx" ON "EventContribution"("objectiveId");

-- CreateIndex
CREATE UNIQUE INDEX "EventReward_idempotencyKey_key" ON "EventReward"("idempotencyKey");

-- CreateIndex
CREATE INDEX "EventReward_eventId_citizenId_idx" ON "EventReward"("eventId", "citizenId");

-- CreateIndex
CREATE UNIQUE INDEX "CitizenPresence_citizenId_key" ON "CitizenPresence"("citizenId");

-- CreateIndex
CREATE INDEX "CitizenPresence_status_idx" ON "CitizenPresence"("status");

-- CreateIndex
CREATE INDEX "CivilizationAnnouncement_publishedAt_idx" ON "CivilizationAnnouncement"("publishedAt");

-- CreateIndex
CREATE INDEX "EventDiscussionMessage_eventId_createdAt_idx" ON "EventDiscussionMessage"("eventId", "createdAt");

-- AddForeignKey
ALTER TABLE "CivilizationEvent" ADD CONSTRAINT "CivilizationEvent_hostCitizenId_fkey" FOREIGN KEY ("hostCitizenId") REFERENCES "Citizen"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CivilizationEvent" ADD CONSTRAINT "CivilizationEvent_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventObjective" ADD CONSTRAINT "EventObjective_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "CivilizationEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRegistration" ADD CONSTRAINT "EventRegistration_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "CivilizationEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRegistration" ADD CONSTRAINT "EventRegistration_citizenId_fkey" FOREIGN KEY ("citizenId") REFERENCES "Citizen"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventContribution" ADD CONSTRAINT "EventContribution_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "CivilizationEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventContribution" ADD CONSTRAINT "EventContribution_objectiveId_fkey" FOREIGN KEY ("objectiveId") REFERENCES "EventObjective"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventContribution" ADD CONSTRAINT "EventContribution_citizenId_fkey" FOREIGN KEY ("citizenId") REFERENCES "Citizen"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventReward" ADD CONSTRAINT "EventReward_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "CivilizationEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventReward" ADD CONSTRAINT "EventReward_citizenId_fkey" FOREIGN KEY ("citizenId") REFERENCES "Citizen"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CitizenPresence" ADD CONSTRAINT "CitizenPresence_citizenId_fkey" FOREIGN KEY ("citizenId") REFERENCES "Citizen"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CivilizationAnnouncement" ADD CONSTRAINT "CivilizationAnnouncement_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventDiscussionMessage" ADD CONSTRAINT "EventDiscussionMessage_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "CivilizationEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventDiscussionMessage" ADD CONSTRAINT "EventDiscussionMessage_citizenId_fkey" FOREIGN KEY ("citizenId") REFERENCES "Citizen"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
