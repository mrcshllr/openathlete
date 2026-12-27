-- CreateEnum
CREATE TYPE "route_map_status" AS ENUM ('BUILDING', 'READY', 'FAILED');

-- CreateTable
CREATE TABLE "route" (
    "route_id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "distance" DOUBLE PRECISION NOT NULL,
    "climb" DOUBLE PRECISION NOT NULL,
    "descent" DOUBLE PRECISION NOT NULL,
    "profile" JSONB NOT NULL,
    "waypoints" JSONB NOT NULL DEFAULT '[]',
    "athlete_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "route_pkey" PRIMARY KEY ("route_id")
);

-- CreateTable
CREATE TABLE "route_map" (
    "width" INTEGER NOT NULL,
    "detail" TEXT NOT NULL,
    "status" "route_map_status" NOT NULL DEFAULT 'BUILDING',
    "failure" TEXT,
    "done" INTEGER NOT NULL DEFAULT 0,
    "total" INTEGER NOT NULL,
    "tiles" BIGINT[],
    "bytes" INTEGER NOT NULL DEFAULT 0,
    "version" TEXT NOT NULL,
    "route_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "route_map_pkey" PRIMARY KEY ("route_id")
);

-- CreateTable
CREATE TABLE "map_tile" (
    "source" TEXT NOT NULL,
    "key" BIGINT NOT NULL,
    "image" BYTEA,
    "fetched_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "map_tile_pkey" PRIMARY KEY ("source","key")
);

-- CreateIndex
CREATE INDEX "route_athlete_id_idx" ON "route"("athlete_id");

-- AddForeignKey
ALTER TABLE "route" ADD CONSTRAINT "route_athlete_id_fkey" FOREIGN KEY ("athlete_id") REFERENCES "athlete"("athlete_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_map" ADD CONSTRAINT "route_map_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "route"("route_id") ON DELETE CASCADE ON UPDATE CASCADE;
