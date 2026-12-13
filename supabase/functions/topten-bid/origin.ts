// Public verification key only. The corresponding signer lives in the Cloudflare Worker.
const publicKey = "MCowBQYDK2VwAyEA3YrbkoTDU1h7RHM2rFbvnsnMU7VvOKmVhMLOGLVoWQY=";
const decode = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export async function verifiedCountry(id: string, proof: unknown): Promise<string> {
  if (!proof || typeof proof !== "object") throw new TypeError("invalid_origin");
  const { country, expires, signature } = proof as Record<string, unknown>;
  const now = Math.floor(Date.now()/1000);
  if (typeof country !== "string" || !/^[A-Z]{2}$/.test(country) ||
      typeof expires !== "number" || !Number.isInteger(expires) || expires < now || expires > now+150 ||
      typeof signature !== "string" || !/^[A-Za-z0-9+/]{86}==$/.test(signature)) throw new TypeError("invalid_origin");
  const key = await crypto.subtle.importKey("spki", decode(publicKey), "Ed25519", false, ["verify"]);
  const message = new TextEncoder().encode(`topten-bid:${id}:${country}:${expires}`);
  if (!await crypto.subtle.verify("Ed25519", key, decode(signature), message)) throw new TypeError("invalid_origin");
  return country;
}
