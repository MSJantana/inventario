-- Alinha a estrutura de PRODUCAO com a estrutura atual de DESENVOLVIMENTO.
-- Origem do diff: 10.12.0.9/inventario. Destino: 10.12.3.231/inventario.
-- Gerado pelo Prisma migrate diff; este arquivo NAO foi executado.
-- Revise novamente os dados de producao antes de aplicar, especialmente colunas/tipos alterados.
-- Confira o alvo antes de executar: SELECT DATABASE(), @@hostname;

-- DropForeignKey
ALTER TABLE `MovimentacaoEmprestimo` DROP FOREIGN KEY `MovimentacaoEmprestimo_escolaId_fkey`;

-- DropForeignKey
ALTER TABLE `MovimentacaoEmprestimo` DROP FOREIGN KEY `MovimentacaoEmprestimo_movimentacaoId_fkey`;

-- DropForeignKey
ALTER TABLE `MovimentacaoEmprestimo` DROP FOREIGN KEY `MovimentacaoEmprestimo_movimentacaoSaidaId_fkey`;

-- DropForeignKey
ALTER TABLE `MovimentacaoManutencao` DROP FOREIGN KEY `MovimentacaoManutencao_movimentacaoEnvioId_fkey`;

-- DropIndex
DROP INDEX `RevokedToken_jti_idx` ON `RevokedToken`;

-- AlterTable
ALTER TABLE `CentroMidia` MODIFY `status` enum('DISPONIVEL','EM_USO','EM_MANUTENCAO','DESCARTADO','RESERVADO') NOT NULL DEFAULT 'DISPONIVEL';

-- AlterTable
ALTER TABLE `Equipamento` ADD COLUMN `macadress` VARCHAR(191) NULL,
    MODIFY `status` enum('DISPONIVEL','EM_USO','EM_MANUTENCAO','DESCARTADO','RESERVADO','EMPRESTADO','FORMATADO','DOADO') NOT NULL DEFAULT 'DISPONIVEL',
    MODIFY `setor` varchar(255) NULL,
    MODIFY `responsavel` varchar(255) NULL;

-- AlterTable
ALTER TABLE `Movimentacao` ADD COLUMN `cautelaNumero` VARCHAR(191) NULL,
    ADD COLUMN `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `dataEntrega` DATETIME(3) NULL,
    ADD COLUMN `dataRetorno` DATETIME(3) NULL,
    ADD COLUMN `departamento` VARCHAR(191) NULL,
    ADD COLUMN `emprestimoContatoTel` VARCHAR(191) NULL,
    ADD COLUMN `emprestimoDataPrevista` DATETIME(3) NULL,
    ADD COLUMN `emprestimoNomeContato` VARCHAR(191) NULL,
    ADD COLUMN `manutencaoFornecedor` VARCHAR(191) NULL,
    ADD COLUMN `manutencaoTipo` VARCHAR(191) NULL,
    ADD COLUMN `transferenciaDestino` VARCHAR(191) NULL,
    ADD COLUMN `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    MODIFY `tipoMovimento` enum('ENTRADA','SAIDA','TRANSFERENCIA','MANUTENCAO','DESCARTE','MANUTENCAO_ENVIO','MANUTENCAO_RETORNO','FORMATACAO','EMPRESTIMO','DEVOLUCAO','DOACAO','AJUSTE') NOT NULL DEFAULT 'AJUSTE',
    MODIFY `snapshotAntes` longtext NULL,
    MODIFY `snapshotDepois` longtext NULL;

-- AlterTable
ALTER TABLE `MovimentacaoDoacao` MODIFY `updatedAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3);

-- AlterTable
ALTER TABLE `MovimentacaoEmprestimo` DROP PRIMARY KEY,
    MODIFY `id` varchar(36) NOT NULL,
    MODIFY `movimentacaoId` varchar(36) NOT NULL,
    MODIFY `movimentacaoSaidaId` varchar(36) NULL,
    MODIFY `beneficiarioNome` varchar(255) NOT NULL,
    MODIFY `beneficiarioDocumento` varchar(64) NULL,
    MODIFY `beneficiarioContato` varchar(255) NULL,
    MODIFY `tomadorNome` varchar(255) NULL,
    MODIFY `tomadorCargo` varchar(255) NULL,
    MODIFY `localDestino` varchar(255) NULL,
    MODIFY `estadoConservacaoSaida` varchar(255) NULL,
    MODIFY `estadoConservacaoRetorno` varchar(255) NULL,
    MODIFY `termoAssinado` tinyint(1) NOT NULL DEFAULT false,
    MODIFY `termoUrl` varchar(511) NULL,
    MODIFY `escolaId` varchar(36) NULL,
    MODIFY `updatedAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD PRIMARY KEY (`id` ASC);

-- AlterTable
ALTER TABLE `MovimentacaoManutencao` MODIFY `movimentacaoEnvioId` varchar(36) NULL,
    MODIFY `pecasTrocadas` longtext NULL,
    MODIFY `updatedAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3);

-- AlterTable
ALTER TABLE `UsuarioEscola` ADD COLUMN `id` VARCHAR(191) NULL;

-- CreateIndex
CREATE INDEX `MovimentacaoDoacao_beneficiarioNome_idx` ON `MovimentacaoDoacao`(`beneficiarioNome` ASC);

-- AddForeignKey
ALTER TABLE `MovimentacaoEmprestimo` ADD CONSTRAINT `mov_emprestimo_escola_fk` FOREIGN KEY (`escolaId`) REFERENCES `Escola`(`id`) ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `MovimentacaoEmprestimo` ADD CONSTRAINT `mov_emprestimo_mov_fk` FOREIGN KEY (`movimentacaoId`) REFERENCES `Movimentacao`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `MovimentacaoEmprestimo` ADD CONSTRAINT `mov_emprestimo_saida_fk` FOREIGN KEY (`movimentacaoSaidaId`) REFERENCES `Movimentacao`(`id`) ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `MovimentacaoManutencao` ADD CONSTRAINT `fk_mov_manut_envio` FOREIGN KEY (`movimentacaoEnvioId`) REFERENCES `Movimentacao`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RevokedToken` ADD CONSTRAINT `RevokedToken_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `Usuario`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- RenameIndex
ALTER TABLE `MovimentacaoEmprestimo` RENAME INDEX `MovimentacaoEmprestimo_escolaId_fkey` TO `mov_emprestimo_escola_fk`;

-- RenameIndex
ALTER TABLE `MovimentacaoEmprestimo` RENAME INDEX `MovimentacaoEmprestimo_movimentacaoId_key` TO `movimentacaoId`;

-- RenameIndex
ALTER TABLE `MovimentacaoEmprestimo` RENAME INDEX `MovimentacaoEmprestimo_movimentacaoSaidaId_idx` TO `idx_mov_emprestimo_saida`;

