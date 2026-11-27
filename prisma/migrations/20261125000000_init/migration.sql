-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "EmployeeStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "AssignmentStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "LeaveType" AS ENUM ('PLANNED', 'SICK', 'PERSONAL', 'OTHER');

-- CreateEnum
CREATE TYPE "LeaveStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CompOffStatus" AS ENUM ('AVAILABLE', 'USED', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RosterStatus" AS ENUM ('DRAFT', 'GENERATED', 'NEEDS_REVIEW', 'PUBLISHED', 'INVALID');

-- CreateEnum
CREATE TYPE "RosterAssignmentSource" AS ENUM ('GENERATED', 'MANUAL');

-- CreateEnum
CREATE TYPE "ConflictSeverity" AS ENUM ('CRITICAL', 'WARNING');

-- CreateEnum
CREATE TYPE "ConflictStatus" AS ENUM ('UNRESOLVED', 'RESOLVED', 'ACKNOWLEDGED');

-- CreateEnum
CREATE TYPE "DayOfWeek" AS ENUM ('SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY');

-- CreateTable
CREATE TABLE "Employee" (
    "id" TEXT NOT NULL,
    "employeeCode" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "title" TEXT,
    "status" "EmployeeStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Employee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Brand" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Brand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Process" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Process_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Pod" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "brandId" TEXT,
    "leadEmployeeId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Pod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeePod" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "podId" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeePod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeeBrandAssignment" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "status" "AssignmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "startDate" DATE,
    "endDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeeBrandAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeeProcessAssignment" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "processId" TEXT NOT NULL,
    "status" "AssignmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "startDate" DATE,
    "endDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeeProcessAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkingRule" (
    "id" TEXT NOT NULL,
    "processId" TEXT NOT NULL,
    "dayOfWeek" "DayOfWeek" NOT NULL,
    "isWorkingDay" BOOLEAN NOT NULL DEFAULT true,
    "startTime" TEXT,
    "endTime" TEXT,
    "effectiveFrom" DATE,
    "effectiveTo" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkingRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeeAvailability" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "dayOfWeek" "DayOfWeek",
    "date" DATE,
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "startTime" TEXT,
    "endTime" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeeAvailability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeeklyOff" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "dayOfWeek" "DayOfWeek" NOT NULL,
    "effectiveFrom" DATE,
    "effectiveTo" DATE,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WeeklyOff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicHoliday" (
    "id" TEXT NOT NULL,
    "brandId" TEXT,
    "processId" TEXT,
    "date" DATE NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PublicHoliday_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeaveRequest" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "type" "LeaveType" NOT NULL DEFAULT 'PLANNED',
    "status" "LeaveStatus" NOT NULL DEFAULT 'PENDING',
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "reason" TEXT,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LeaveRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompOff" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "status" "CompOffStatus" NOT NULL DEFAULT 'AVAILABLE',
    "reason" TEXT,
    "earnedDate" DATE,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompOff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Roster" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "month" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "status" "RosterStatus" NOT NULL DEFAULT 'DRAFT',
    "generatedAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Roster_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RosterAssignment" (
    "id" TEXT NOT NULL,
    "rosterId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "processId" TEXT NOT NULL,
    "podId" TEXT,
    "date" DATE NOT NULL,
    "source" "RosterAssignmentSource" NOT NULL DEFAULT 'GENERATED',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RosterAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CoverageRequirement" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "processId" TEXT NOT NULL,
    "dayOfWeek" "DayOfWeek",
    "date" DATE,
    "minEmployees" INTEGER NOT NULL,
    "maxEmployees" INTEGER,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CoverageRequirement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RosterConflict" (
    "id" TEXT NOT NULL,
    "rosterId" TEXT NOT NULL,
    "brandId" TEXT,
    "processId" TEXT,
    "employeeId" TEXT,
    "date" DATE NOT NULL,
    "severity" "ConflictSeverity" NOT NULL DEFAULT 'CRITICAL',
    "status" "ConflictStatus" NOT NULL DEFAULT 'UNRESOLVED',
    "reason" TEXT NOT NULL,
    "requiredCount" INTEGER,
    "availableCount" INTEGER,
    "suggestions" TEXT[],
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RosterConflict_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Employee_employeeCode_key" ON "Employee"("employeeCode");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_email_key" ON "Employee"("email");

-- CreateIndex
CREATE INDEX "Employee_status_idx" ON "Employee"("status");

-- CreateIndex
CREATE INDEX "Employee_lastName_firstName_idx" ON "Employee"("lastName", "firstName");

-- CreateIndex
CREATE UNIQUE INDEX "Brand_name_key" ON "Brand"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Brand_slug_key" ON "Brand"("slug");

-- CreateIndex
CREATE INDEX "Brand_isActive_idx" ON "Brand"("isActive");

-- CreateIndex
CREATE INDEX "Process_brandId_idx" ON "Process"("brandId");

-- CreateIndex
CREATE INDEX "Process_isActive_idx" ON "Process"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "Process_brandId_name_key" ON "Process"("brandId", "name");

-- CreateIndex
CREATE INDEX "Pod_brandId_idx" ON "Pod"("brandId");

-- CreateIndex
CREATE INDEX "Pod_leadEmployeeId_idx" ON "Pod"("leadEmployeeId");

-- CreateIndex
CREATE INDEX "Pod_isActive_idx" ON "Pod"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "Pod_name_brandId_key" ON "Pod"("name", "brandId");

-- CreateIndex
CREATE INDEX "EmployeePod_podId_idx" ON "EmployeePod"("podId");

-- CreateIndex
CREATE INDEX "EmployeePod_employeeId_idx" ON "EmployeePod"("employeeId");

-- CreateIndex
CREATE INDEX "EmployeePod_isActive_idx" ON "EmployeePod"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeePod_employeeId_podId_key" ON "EmployeePod"("employeeId", "podId");

-- CreateIndex
CREATE INDEX "EmployeeBrandAssignment_brandId_idx" ON "EmployeeBrandAssignment"("brandId");

-- CreateIndex
CREATE INDEX "EmployeeBrandAssignment_employeeId_idx" ON "EmployeeBrandAssignment"("employeeId");

-- CreateIndex
CREATE INDEX "EmployeeBrandAssignment_status_idx" ON "EmployeeBrandAssignment"("status");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeBrandAssignment_employeeId_brandId_key" ON "EmployeeBrandAssignment"("employeeId", "brandId");

-- CreateIndex
CREATE INDEX "EmployeeProcessAssignment_processId_idx" ON "EmployeeProcessAssignment"("processId");

-- CreateIndex
CREATE INDEX "EmployeeProcessAssignment_employeeId_idx" ON "EmployeeProcessAssignment"("employeeId");

-- CreateIndex
CREATE INDEX "EmployeeProcessAssignment_status_idx" ON "EmployeeProcessAssignment"("status");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeProcessAssignment_employeeId_processId_key" ON "EmployeeProcessAssignment"("employeeId", "processId");

-- CreateIndex
CREATE INDEX "WorkingRule_processId_idx" ON "WorkingRule"("processId");

-- CreateIndex
CREATE INDEX "WorkingRule_dayOfWeek_idx" ON "WorkingRule"("dayOfWeek");

-- CreateIndex
CREATE UNIQUE INDEX "WorkingRule_processId_dayOfWeek_effectiveFrom_effectiveTo_key" ON "WorkingRule"("processId", "dayOfWeek", "effectiveFrom", "effectiveTo");

-- CreateIndex
CREATE INDEX "EmployeeAvailability_employeeId_idx" ON "EmployeeAvailability"("employeeId");

-- CreateIndex
CREATE INDEX "EmployeeAvailability_date_idx" ON "EmployeeAvailability"("date");

-- CreateIndex
CREATE INDEX "EmployeeAvailability_dayOfWeek_idx" ON "EmployeeAvailability"("dayOfWeek");

-- CreateIndex
CREATE INDEX "WeeklyOff_employeeId_idx" ON "WeeklyOff"("employeeId");

-- CreateIndex
CREATE INDEX "WeeklyOff_dayOfWeek_idx" ON "WeeklyOff"("dayOfWeek");

-- CreateIndex
CREATE INDEX "WeeklyOff_isActive_idx" ON "WeeklyOff"("isActive");

-- CreateIndex
CREATE INDEX "PublicHoliday_date_idx" ON "PublicHoliday"("date");

-- CreateIndex
CREATE INDEX "PublicHoliday_brandId_idx" ON "PublicHoliday"("brandId");

-- CreateIndex
CREATE INDEX "PublicHoliday_processId_idx" ON "PublicHoliday"("processId");

-- CreateIndex
CREATE INDEX "PublicHoliday_isActive_idx" ON "PublicHoliday"("isActive");

-- CreateIndex
CREATE INDEX "LeaveRequest_employeeId_idx" ON "LeaveRequest"("employeeId");

-- CreateIndex
CREATE INDEX "LeaveRequest_status_idx" ON "LeaveRequest"("status");

-- CreateIndex
CREATE INDEX "LeaveRequest_startDate_endDate_idx" ON "LeaveRequest"("startDate", "endDate");

-- CreateIndex
CREATE INDEX "CompOff_employeeId_idx" ON "CompOff"("employeeId");

-- CreateIndex
CREATE INDEX "CompOff_date_idx" ON "CompOff"("date");

-- CreateIndex
CREATE INDEX "CompOff_status_idx" ON "CompOff"("status");

-- CreateIndex
CREATE INDEX "Roster_month_year_idx" ON "Roster"("month", "year");

-- CreateIndex
CREATE INDEX "Roster_status_idx" ON "Roster"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Roster_name_month_year_key" ON "Roster"("name", "month", "year");

-- CreateIndex
CREATE INDEX "RosterAssignment_rosterId_idx" ON "RosterAssignment"("rosterId");

-- CreateIndex
CREATE INDEX "RosterAssignment_employeeId_idx" ON "RosterAssignment"("employeeId");

-- CreateIndex
CREATE INDEX "RosterAssignment_brandId_idx" ON "RosterAssignment"("brandId");

-- CreateIndex
CREATE INDEX "RosterAssignment_processId_idx" ON "RosterAssignment"("processId");

-- CreateIndex
CREATE INDEX "RosterAssignment_podId_idx" ON "RosterAssignment"("podId");

-- CreateIndex
CREATE INDEX "RosterAssignment_date_idx" ON "RosterAssignment"("date");

-- CreateIndex
CREATE UNIQUE INDEX "RosterAssignment_rosterId_employeeId_processId_date_key" ON "RosterAssignment"("rosterId", "employeeId", "processId", "date");

-- CreateIndex
CREATE INDEX "CoverageRequirement_brandId_idx" ON "CoverageRequirement"("brandId");

-- CreateIndex
CREATE INDEX "CoverageRequirement_processId_idx" ON "CoverageRequirement"("processId");

-- CreateIndex
CREATE INDEX "CoverageRequirement_dayOfWeek_idx" ON "CoverageRequirement"("dayOfWeek");

-- CreateIndex
CREATE INDEX "CoverageRequirement_date_idx" ON "CoverageRequirement"("date");

-- CreateIndex
CREATE INDEX "CoverageRequirement_isActive_idx" ON "CoverageRequirement"("isActive");

-- CreateIndex
CREATE INDEX "RosterConflict_rosterId_idx" ON "RosterConflict"("rosterId");

-- CreateIndex
CREATE INDEX "RosterConflict_brandId_idx" ON "RosterConflict"("brandId");

-- CreateIndex
CREATE INDEX "RosterConflict_processId_idx" ON "RosterConflict"("processId");

-- CreateIndex
CREATE INDEX "RosterConflict_employeeId_idx" ON "RosterConflict"("employeeId");

-- CreateIndex
CREATE INDEX "RosterConflict_date_idx" ON "RosterConflict"("date");

-- CreateIndex
CREATE INDEX "RosterConflict_status_idx" ON "RosterConflict"("status");

-- CreateIndex
CREATE INDEX "RosterConflict_severity_idx" ON "RosterConflict"("severity");

-- AddForeignKey
ALTER TABLE "Process" ADD CONSTRAINT "Process_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pod" ADD CONSTRAINT "Pod_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pod" ADD CONSTRAINT "Pod_leadEmployeeId_fkey" FOREIGN KEY ("leadEmployeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeePod" ADD CONSTRAINT "EmployeePod_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeePod" ADD CONSTRAINT "EmployeePod_podId_fkey" FOREIGN KEY ("podId") REFERENCES "Pod"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeBrandAssignment" ADD CONSTRAINT "EmployeeBrandAssignment_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeBrandAssignment" ADD CONSTRAINT "EmployeeBrandAssignment_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeProcessAssignment" ADD CONSTRAINT "EmployeeProcessAssignment_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeProcessAssignment" ADD CONSTRAINT "EmployeeProcessAssignment_processId_fkey" FOREIGN KEY ("processId") REFERENCES "Process"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkingRule" ADD CONSTRAINT "WorkingRule_processId_fkey" FOREIGN KEY ("processId") REFERENCES "Process"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeAvailability" ADD CONSTRAINT "EmployeeAvailability_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeeklyOff" ADD CONSTRAINT "WeeklyOff_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicHoliday" ADD CONSTRAINT "PublicHoliday_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicHoliday" ADD CONSTRAINT "PublicHoliday_processId_fkey" FOREIGN KEY ("processId") REFERENCES "Process"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompOff" ADD CONSTRAINT "CompOff_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RosterAssignment" ADD CONSTRAINT "RosterAssignment_rosterId_fkey" FOREIGN KEY ("rosterId") REFERENCES "Roster"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RosterAssignment" ADD CONSTRAINT "RosterAssignment_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RosterAssignment" ADD CONSTRAINT "RosterAssignment_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RosterAssignment" ADD CONSTRAINT "RosterAssignment_processId_fkey" FOREIGN KEY ("processId") REFERENCES "Process"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RosterAssignment" ADD CONSTRAINT "RosterAssignment_podId_fkey" FOREIGN KEY ("podId") REFERENCES "Pod"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoverageRequirement" ADD CONSTRAINT "CoverageRequirement_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoverageRequirement" ADD CONSTRAINT "CoverageRequirement_processId_fkey" FOREIGN KEY ("processId") REFERENCES "Process"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RosterConflict" ADD CONSTRAINT "RosterConflict_rosterId_fkey" FOREIGN KEY ("rosterId") REFERENCES "Roster"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RosterConflict" ADD CONSTRAINT "RosterConflict_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RosterConflict" ADD CONSTRAINT "RosterConflict_processId_fkey" FOREIGN KEY ("processId") REFERENCES "Process"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RosterConflict" ADD CONSTRAINT "RosterConflict_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;
