import type {FarmerRecord} from '../types/farmer';
import type {EncryptedLocalProject} from '../types/template';
import {idbClearStore, idbDelete, idbGetAll, idbPut, isIndexedDbAvailable, STORES} from './indexeddb';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations: 150000,
      hash: 'SHA-256',
    },
    baseKey,
    {name: 'AES-GCM', length: 256},
    false,
    ['encrypt', 'decrypt'],
  );
}

/**
 * Encrypts a FarmerRecord locally using Web Crypto AES-GCM with a user-supplied passphrase.
 * Aadhaar is stripped by default unless explicitly requested by the user.
 */
export async function encryptFarmerProject(
  record: FarmerRecord,
  passphrase: string,
  label: string,
  includeAadhaar = false,
): Promise<EncryptedLocalProject> {
  if (passphrase.trim().length < 6) {
    throw new Error('Passphrase must be at least 6 characters.');
  }

  const sanitizedRecord: FarmerRecord = {
    ...record,
    aadhaarOptional: includeAadhaar ? record.aadhaarOptional : '',
    pages: record.pages.map((p) => ({...p, previewDataUrl: undefined})),
  };

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt);
  const plaintext = new TextEncoder().encode(JSON.stringify(sanitizedRecord));
  const encryptedBuffer = await crypto.subtle.encrypt(
    {name: 'AES-GCM', iv: iv.buffer as ArrayBuffer},
    key,
    plaintext,
  );

  return {
    projectId: `enc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    label: label.trim() || 'Encrypted Local Project',
    createdAt: new Date().toISOString(),
    saltBase64: bytesToBase64(salt),
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(new Uint8Array(encryptedBuffer)),
  };
}

export async function decryptFarmerProject(
  project: EncryptedLocalProject,
  passphrase: string,
): Promise<FarmerRecord> {
  const salt = base64ToBytes(project.saltBase64);
  const iv = base64ToBytes(project.ivBase64);
  const ciphertext = base64ToBytes(project.ciphertextBase64);
  const key = await deriveAesKey(passphrase, salt);

  try {
    const decrypted = await crypto.subtle.decrypt(
      {name: 'AES-GCM', iv: iv.buffer as ArrayBuffer},
      key,
      ciphertext.buffer as ArrayBuffer,
    );
    const json = new TextDecoder().decode(decrypted);
    return JSON.parse(json) as FarmerRecord;
  } catch {
    throw new Error('Unable to decrypt project. Verify your passphrase and try again.');
  }
}

export async function listEncryptedProjects(): Promise<EncryptedLocalProject[]> {
  if (!isIndexedDbAvailable()) return [];
  const rows = await idbGetAll<EncryptedLocalProject>(STORES.ENCRYPTED_PROJECTS);
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveEncryptedProject(project: EncryptedLocalProject): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  await idbPut(STORES.ENCRYPTED_PROJECTS, project);
}

export async function deleteEncryptedProject(projectId: string): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  await idbDelete(STORES.ENCRYPTED_PROJECTS, projectId);
}

export async function clearAllEncryptedProjects(): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  await idbClearStore(STORES.ENCRYPTED_PROJECTS);
}
