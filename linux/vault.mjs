import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

function defaultKeyFile() {
  if (process.env.WEBCODEX_KEY_FILE) {
    return path.resolve(process.env.WEBCODEX_KEY_FILE);
  }
  const configHome = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(configHome, 'web-codex', 'master.key');
}

function getMachineBinding() {
  const uid = typeof process.getuid === 'function' ? String(process.getuid()) : os.userInfo().username;
  let machineId = '';
  for (const p of ['/etc/machine-id', '/var/lib/dbus/machine-id']) {
    try {
      if (fs.existsSync(p)) {
        machineId = fs.readFileSync(p, 'utf8').trim();
        if (machineId) break;
      }
    } catch {}
  }
  return `${uid}:${machineId || os.hostname()}`;
}

function ensureMasterKey(keyFile) {
  fs.mkdirSync(path.dirname(keyFile), { recursive: true, mode: 0o700 });
  if (fs.existsSync(keyFile)) {
    const raw = fs.readFileSync(keyFile, 'utf8').trim();
    if (raw.length >= 32) return Buffer.from(raw, 'hex');
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(keyFile, key.toString('hex') + '\n', { encoding: 'utf8', mode: 0o600 });
  try {
    fs.chmodSync(keyFile, 0o600);
  } catch {}
  return key;
}

function deriveKey(masterKey, salt) {
  const binding = Buffer.from(getMachineBinding(), 'utf8');
  return crypto.scryptSync(Buffer.concat([masterKey, binding]), salt, 32);
}

export function redactSecret(text, secret) {
  if (!text) return text;
  let out = String(text);
  if (secret) out = out.split(secret).join('[REDACTED]');
  return out.replace(/sk-[A-Za-z0-9_-]{12,}/g, '[REDACTED]');
}

export class LinuxTunnelVault {
  constructor(dataDir, keyFile = defaultKeyFile()) {
    this.stateFile = path.join(dataDir, 'tunnel-state.enc');
    this.keyFile = keyFile;
  }

  hasSavedState() {
    return fs.existsSync(this.stateFile);
  }

  saveState({ tunnelId, apiKey, autoConnect = true, verifiedAt = new Date().toISOString() }) {
    if (!tunnelId || !apiKey) {
      throw new Error('tunnelId and apiKey are required.');
    }
    fs.mkdirSync(path.dirname(this.stateFile), { recursive: true, mode: 0o700 });
    const masterKey = ensureMasterKey(this.keyFile);
    const salt = crypto.randomBytes(16);
    const iv = crypto.randomBytes(12);
    const key = deriveKey(masterKey, salt);

    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const payload = JSON.stringify({ tunnelId, apiKey, autoConnect: Boolean(autoConnect), verifiedAt });
    const encrypted = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();

    const envelope = {
      v: 1,
      alg: 'aes-256-gcm',
      salt: salt.toString('base64'),
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      data: encrypted.toString('base64'),
    };
    const tmp = `${this.stateFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(envelope, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, this.stateFile);
    try {
      fs.chmodSync(this.stateFile, 0o600);
    } catch {}
    return true;
  }

  loadState() {
    if (!fs.existsSync(this.stateFile)) return null;
    const envelope = JSON.parse(fs.readFileSync(this.stateFile, 'utf8'));
    if (envelope.v !== 1 || envelope.alg !== 'aes-256-gcm') {
      throw new Error('Unsupported encrypted tunnel state format.');
    }
    const masterKey = ensureMasterKey(this.keyFile);
    const salt = Buffer.from(envelope.salt, 'base64');
    const iv = Buffer.from(envelope.iv, 'base64');
    const tag = Buffer.from(envelope.tag, 'base64');
    const data = Buffer.from(envelope.data, 'base64');
    const key = deriveKey(masterKey, salt);

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    return JSON.parse(plain);
  }

  clearState() {
    if (fs.existsSync(this.stateFile)) {
      fs.unlinkSync(this.stateFile);
      return true;
    }
    return false;
  }
}
