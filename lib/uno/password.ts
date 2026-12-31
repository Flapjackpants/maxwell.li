import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize("NFKC"), salt, 64, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${(await derive(password, salt)).toString("hex")}`;
}

/** Does the same work without a stored hash, so timing does not reveal which names exist. */
export async function checkPassword(password: string, stored: string | null): Promise<boolean> {
  const [salt, hash] = (stored ?? `none:${"00".repeat(64)}`).split(":");
  const matches = timingSafeEqual(await derive(password, salt), Buffer.from(hash, "hex"));
  return stored !== null && matches;
}
