// Grava a chave da service account como secret do Worker de produção, com validação.
//   npm run secret:sa -- C:\chaves\barber-service-account.json
//
// Evita o problema do PowerShell de mandar o conteúdo vazio pelo "|".

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const file = process.argv[2];
if (!file) {
  console.error('Uso: npm run secret:sa -- caminho\\service-account.json');
  process.exit(1);
}

let raw;
try {
  raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
} catch {
  console.error(`Não consegui ler ${file}.`);
  process.exit(1);
}

let sa;
try {
  sa = JSON.parse(raw);
} catch {
  console.error('O arquivo não é um JSON válido. Baixe de novo em Firebase > Configurações do projeto > Contas de serviço.');
  process.exit(1);
}
if (!sa.client_email || !sa.private_key || sa.type !== 'service_account') {
  console.error('Este JSON não é uma chave de service account (faltam client_email/private_key).');
  process.exit(1);
}

console.log(`Enviando a chave de ${sa.client_email} (projeto ${sa.project_id}) para o Worker de produção...`);
const workerDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'worker');
const r = spawnSync('npx wrangler secret put FIREBASE_SERVICE_ACCOUNT --env production', {
  cwd: workerDir,
  input: JSON.stringify(sa), // uma linha só, sem BOM
  stdio: ['pipe', 'inherit', 'inherit'],
  shell: true,
});
if (r.status !== 0) process.exit(r.status ?? 1);
console.log('Pronto. Confira em https://barber-api-production.<sua-conta>.workers.dev/health ("serviceAccount": "ok").');
