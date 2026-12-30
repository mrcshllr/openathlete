-- CreateEnum
CREATE TYPE "map_area_status" AS ENUM ('BUILDING', 'READY', 'FAILED');

-- CreateTable
CREATE TABLE "map_area" (
    "map_area_id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "pois" TEXT[],
    "bbox" DOUBLE PRECISION[],
    "width" INTEGER,
    "line" JSONB,
    "status" "map_area_status" NOT NULL DEFAULT 'BUILDING',
    "failure" TEXT,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "version" TEXT NOT NULL,
    "map_bytes" INTEGER NOT NULL DEFAULT 0,
    "height_bytes" INTEGER NOT NULL DEFAULT 0,
    "data_from" TIMESTAMP(3),
    "sources" JSONB NOT NULL DEFAULT '[]',
    "watch_version" TEXT,
    "watch_progress" INTEGER NOT NULL DEFAULT 0,
    "watch_at" TIMESTAMP(3),
    "athlete_id" INTEGER NOT NULL,
    "route_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "map_area_pkey" PRIMARY KEY ("map_area_id")
);

-- CreateTable
CREATE TABLE "map_area_piece" (
    "version" TEXT NOT NULL,
    "part" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "map_area_id" INTEGER NOT NULL,

    CONSTRAINT "map_area_piece_pkey" PRIMARY KEY ("map_area_id","version","part","number")
);

-- CreateTable
CREATE TABLE "watch_map_settings" (
    "kind" TEXT NOT NULL,
    "changed_at" TIMESTAMP(3) NOT NULL,
    "athlete_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "watch_map_settings_pkey" PRIMARY KEY ("athlete_id")
);

-- CreateIndex
CREATE INDEX "map_area_athlete_id_idx" ON "map_area"("athlete_id");

-- CreateIndex
CREATE INDEX "map_area_route_id_idx" ON "map_area"("route_id");

-- AddForeignKey
ALTER TABLE "map_area" ADD CONSTRAINT "map_area_athlete_id_fkey" FOREIGN KEY ("athlete_id") REFERENCES "athlete"("athlete_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "map_area" ADD CONSTRAINT "map_area_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "route"("route_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "map_area_piece" ADD CONSTRAINT "map_area_piece_map_area_id_fkey" FOREIGN KEY ("map_area_id") REFERENCES "map_area"("map_area_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "watch_map_settings" ADD CONSTRAINT "watch_map_settings_athlete_id_fkey" FOREIGN KEY ("athlete_id") REFERENCES "athlete"("athlete_id") ON DELETE CASCADE ON UPDATE CASCADE;


-- The files are packed already: storing them as they are makes reading a part
-- of a piece cheaper
ALTER TABLE "map_area_piece" ALTER COLUMN "data" SET STORAGE EXTERNAL;
