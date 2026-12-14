-- タイヤごとの走行距離の管理（#375）。
-- CreateTable
CREATE TABLE `tires` (
    `id` VARCHAR(191) NOT NULL,
    `vehicle_id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `life_km` INTEGER NULL,
    `initial_km` INTEGER NOT NULL DEFAULT 0,
    `is_retired` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `tires_vehicle_id_idx`(`vehicle_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AlterTable
ALTER TABLE `maintenance_logs` ADD COLUMN `tire_id` VARCHAR(191) NULL;

-- AddForeignKey
ALTER TABLE `tires` ADD CONSTRAINT `tires_vehicle_id_fkey` FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `maintenance_logs` ADD CONSTRAINT `maintenance_logs_tire_id_fkey` FOREIGN KEY (`tire_id`) REFERENCES `tires`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
