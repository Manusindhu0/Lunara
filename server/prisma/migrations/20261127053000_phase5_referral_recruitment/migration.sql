-- CreateEnum
CREATE TYPE "ReferralStatus" AS ENUM ('CLICKED', 'REGISTERED', 'VERIFICATION_PENDING', 'QUALIFIED', 'REWARDED', 'REJECTED');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('REFERRAL_REGISTERED', 'REFERRAL_VERIFIED', 'REFERRAL_QUALIFIED', 'RECRUITMENT_REWARD', 'RECRUITMENT_ACHIEVEMENT', 'RECRUITMENT_LEVEL_UP', 'RECRUITMENT_LEADERBOARD', 'SYSTEM');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ActivityEventType" ADD VALUE 'REFERRAL_REGISTERED';
ALTER TYPE "ActivityEventType" ADD VALUE 'REFERRAL_QUALIFIED';
ALTER TYPE "ActivityEventType" ADD VALUE 'RECRUITMENT_MILESTONE';
ALTER TYPE "ActivityEventType" ADD VALUE 'RECRUITMENT_LEVEL_UP';

-- AlterTable
ALTER TABLE "Citizen" ADD COLUMN     "qualifiedReferralsCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "recruitmentCc" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "recruitmentLevel" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "recruitmentTitle" TEXT NOT NULL DEFAULT 'Unranked',
ADD COLUMN     "recruitmentXp" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "referralCode" TEXT;

-- AlterTable
ALTER TABLE "RewardTransaction" ADD COLUMN     "referralId" TEXT;

-- CreateTable
CREATE TABLE "ReferralVisit" (
    "id" TEXT NOT NULL,
    "referrerCitizenId" TEXT NOT NULL,
    "referralCode" TEXT NOT NULL,
    "visitorTokenHash" TEXT NOT NULL,
    "ipHash" TEXT,
    "userAgentHash" TEXT,
    "landingPath" TEXT,
    "convertedUserId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReferralVisit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Referral" (
    "id" TEXT NOT NULL,
    "referrerCitizenId" TEXT NOT NULL,
    "referredUserId" TEXT NOT NULL,
    "referredCitizenId" TEXT,
    "referralCode" TEXT NOT NULL,
    "visitId" TEXT,
    "status" "ReferralStatus" NOT NULL DEFAULT 'REGISTERED',
    "rewardStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "isSuspicious" BOOLEAN NOT NULL DEFAULT false,
    "fraudFlags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "rejectionReason" TEXT,
    "attributionSource" TEXT NOT NULL DEFAULT 'LINK',
    "ipHash" TEXT,
    "deviceHash" TEXT,
    "clickedAt" TIMESTAMP(3),
    "registeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "emailVerifiedAt" TIMESTAMP(3),
    "eligibilityVerifiedAt" TIMESTAMP(3),
    "qualifiedAt" TIMESTAMP(3),
    "rewardedAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Referral_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecruitmentMilestoneClaim" (
    "id" TEXT NOT NULL,
    "citizenId" TEXT NOT NULL,
    "milestoneKey" TEXT NOT NULL,
    "targetCount" INTEGER NOT NULL,
    "xpGranted" INTEGER NOT NULL,
    "ccGranted" INTEGER NOT NULL,
    "titleUnlocked" TEXT,
    "claimedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecruitmentMilestoneClaim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReferralAuditLog" (
    "id" TEXT NOT NULL,
    "referralId" TEXT NOT NULL,
    "previousStatus" "ReferralStatus",
    "newStatus" "ReferralStatus" NOT NULL,
    "actorType" TEXT NOT NULL DEFAULT 'SYSTEM',
    "actorUserId" TEXT,
    "reason" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReferralAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "citizenId" TEXT,
    "type" "NotificationType" NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "actionUrl" TEXT,
    "metadata" JSONB,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReferralVisit_referrerCitizenId_createdAt_idx" ON "ReferralVisit"("referrerCitizenId", "createdAt");

-- CreateIndex
CREATE INDEX "ReferralVisit_referralCode_idx" ON "ReferralVisit"("referralCode");

-- CreateIndex
CREATE INDEX "ReferralVisit_visitorTokenHash_idx" ON "ReferralVisit"("visitorTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "Referral_referredUserId_key" ON "Referral"("referredUserId");

-- CreateIndex
CREATE UNIQUE INDEX "Referral_referredCitizenId_key" ON "Referral"("referredCitizenId");

-- CreateIndex
CREATE INDEX "Referral_referrerCitizenId_status_idx" ON "Referral"("referrerCitizenId", "status");

-- CreateIndex
CREATE INDEX "Referral_referrerCitizenId_qualifiedAt_idx" ON "Referral"("referrerCitizenId", "qualifiedAt");

-- CreateIndex
CREATE INDEX "Referral_status_idx" ON "Referral"("status");

-- CreateIndex
CREATE INDEX "Referral_ipHash_idx" ON "Referral"("ipHash");

-- CreateIndex
CREATE INDEX "Referral_createdAt_idx" ON "Referral"("createdAt");

-- CreateIndex
CREATE INDEX "RecruitmentMilestoneClaim_citizenId_idx" ON "RecruitmentMilestoneClaim"("citizenId");

-- CreateIndex
CREATE UNIQUE INDEX "RecruitmentMilestoneClaim_citizenId_milestoneKey_key" ON "RecruitmentMilestoneClaim"("citizenId", "milestoneKey");

-- CreateIndex
CREATE INDEX "ReferralAuditLog_referralId_createdAt_idx" ON "ReferralAuditLog"("referralId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_userId_isRead_createdAt_idx" ON "Notification"("userId", "isRead", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_citizenId_createdAt_idx" ON "Notification"("citizenId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Citizen_referralCode_key" ON "Citizen"("referralCode");

-- CreateIndex
CREATE INDEX "Citizen_qualifiedReferralsCount_idx" ON "Citizen"("qualifiedReferralsCount");

-- CreateIndex
CREATE INDEX "Citizen_recruitmentXp_idx" ON "Citizen"("recruitmentXp");

-- CreateIndex
CREATE INDEX "RewardTransaction_referralId_idx" ON "RewardTransaction"("referralId");

-- AddForeignKey
ALTER TABLE "RewardTransaction" ADD CONSTRAINT "RewardTransaction_referralId_fkey" FOREIGN KEY ("referralId") REFERENCES "Referral"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferralVisit" ADD CONSTRAINT "ReferralVisit_referrerCitizenId_fkey" FOREIGN KEY ("referrerCitizenId") REFERENCES "Citizen"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_referrerCitizenId_fkey" FOREIGN KEY ("referrerCitizenId") REFERENCES "Citizen"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_referredUserId_fkey" FOREIGN KEY ("referredUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_referredCitizenId_fkey" FOREIGN KEY ("referredCitizenId") REFERENCES "Citizen"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitmentMilestoneClaim" ADD CONSTRAINT "RecruitmentMilestoneClaim_citizenId_fkey" FOREIGN KEY ("citizenId") REFERENCES "Citizen"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferralAuditLog" ADD CONSTRAINT "ReferralAuditLog_referralId_fkey" FOREIGN KEY ("referralId") REFERENCES "Referral"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_citizenId_fkey" FOREIGN KEY ("citizenId") REFERENCES "Citizen"("id") ON DELETE CASCADE ON UPDATE CASCADE;

