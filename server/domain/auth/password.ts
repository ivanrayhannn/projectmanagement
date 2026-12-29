import { hash, verify } from '@node-rs/argon2'

// Passwords are stored as argon2id hashes (PHC string with its own salt and parameters) in
// users.password_hash. The library's defaults are the OWASP minimum for argon2id
// (19 MiB memory, 2 passes, 1 lane); they are spelled out so a library upgrade cannot lower them.
// algorithm 2 is Algorithm.Argon2id (a const enum, so written as its value).
const ARGON2ID = { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const

/** Shortest password accepted when one is set. */
export const MIN_PASSWORD_LENGTH = 12

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2ID)
}

/** True when the password matches the stored hash; false for a wrong password or a malformed hash. */
export async function verifyPassword(storedHash: string, password: string): Promise<boolean> {
  try {
    return await verify(storedHash, password)
  } catch {
    return false
  }
}
