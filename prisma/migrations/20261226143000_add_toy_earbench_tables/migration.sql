-- Additive tables for Bilibili Toy EarBench integration (zero lock on existing tables)
CREATE TABLE "toy_report_code" (
    "code" VARCHAR(12) NOT NULL,
    "toyOpenId" VARCHAR(128) NOT NULL,
    "payloadJson" JSONB NOT NULL,
    "claimedByUserId" TEXT,
    "claimedAt" TIMESTAMPTZ(6),
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "toy_report_code_pkey" PRIMARY KEY ("code")
);

CREATE INDEX "toy_report_code_toyOpenId_createdAt_idx"
    ON "toy_report_code"("toyOpenId", "createdAt" DESC);

CREATE INDEX "toy_report_code_expiresAt_idx"
    ON "toy_report_code"("expiresAt");

CREATE TABLE "toy_speech_usage" (
    "id" TEXT NOT NULL,
    "toyOpenId" VARCHAR(128) NOT NULL,
    "day" DATE NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "toy_speech_usage_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "toy_speech_usage_toyOpenId_day_key"
    ON "toy_speech_usage"("toyOpenId", "day");

CREATE INDEX "toy_speech_usage_day_idx"
    ON "toy_speech_usage"("day");
