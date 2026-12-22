import assert from 'node:assert/strict';
import { parseSshCommand } from '../src/lib/quickConnect.ts';

const valid = [
  ['ssh root@example.com', { host: 'example.com', port: 22, username: 'root', keyPath: undefined }],
  ['ssh -p 2222 -l deploy -i "C:\\keys\\id ed25519" example.com', { host: 'example.com', port: 2222, username: 'deploy', keyPath: 'C:\\keys\\id ed25519' }],
  ['ssh -i ~/.ssh/id_ed25519 -p 2222 tester@127.0.0.1', { host: '127.0.0.1', port: 2222, username: 'tester', keyPath: '~/.ssh/id_ed25519' }],
  ['ssh [::1]:2200', { host: '::1', port: 2200, username: undefined, keyPath: undefined }],
  ['  ssh   tester@192.168.1.10  ', { host: '192.168.1.10', port: 22, username: 'tester', keyPath: undefined }],
  ['ssh -l admin example.com', { host: 'example.com', port: 22, username: 'admin', keyPath: undefined }],
  ['"C:\\Program Files\\OpenSSH\\ssh.exe" root@example.org', { host: 'example.org', port: 22, username: 'root', keyPath: undefined }],
];
for (const [input, expected] of valid) {
  const result = parseSshCommand(input);
  assert.equal(result.ok, true, `expected valid: ${input}`);
  assert.deepEqual(result.value, expected, input);
}

const invalid = [
  '',
  'ssh',
  'ls -la',
  'ssh root@',
  'ssh -p 0 root@host',
  'ssh -p 70000 root@host',
  'ssh -p abc root@host',
  'ssh -p',
  'ssh -X root@host',
  'ssh root@host uptime',
  'ssh "root@host',
  'ssh @host',
];
for (const input of invalid) {
  const result = parseSshCommand(input);
  assert.equal(result.ok, false, `expected invalid: ${input}`);
  assert.equal(typeof result.error, 'string');
}
console.log(`quickConnect parser: ${valid.length} valid and ${invalid.length} invalid cases passed`);

