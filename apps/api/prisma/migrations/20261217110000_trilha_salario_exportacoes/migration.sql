-- T242 (R-227) — leitura de salário e toda exportação entram na trilha,
-- para qualquer papel. Só o tipo e o id; nunca valores nem o conteúdo.
ALTER TYPE "AuditAction" ADD VALUE 'pessoas.salario.consultado';
ALTER TYPE "AuditAction" ADD VALUE 'exportacao.registrada';
