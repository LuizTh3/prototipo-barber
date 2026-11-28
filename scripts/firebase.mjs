// Executa o Firebase CLI repassando os argumentos.
// No Windows, o emulador do Firestore (Java) falha com "Unable to establish loopback
// connection" quando a pasta temporária do usuário tem espaço no caminho
// (ex.: C:\Users\Nome Sobrenome). Apontamos o socket do Java para uma pasta curta.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const env = { ...process.env };

if (process.platform === 'win32') {
  const tmp = join(root, '.jtmp');
  mkdirSync(tmp, { recursive: true });
  const flag = `-Djdk.net.unixdomain.tmpdir=${tmp.replace(/\\/g, '/')}`;
  env.JAVA_TOOL_OPTIONS = [env.JAVA_TOOL_OPTIONS, flag].filter(Boolean).join(' ');
}

// shell é necessário para achar o firebase.cmd no Windows; por isso montamos o comando já com aspas.
const args = process.argv.slice(2).map((a) => (/\s/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a));
const child = spawn(['firebase', ...args].join(' '), { stdio: 'inherit', env, shell: true, cwd: root });
child.on('exit', (code) => process.exit(code ?? 1));
