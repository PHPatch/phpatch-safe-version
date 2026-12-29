import { createHash, timingSafeEqual } from "node:crypto";

const digest = (s: string) => createHash("sha256").update(s).digest();
export const bearer = (req: Request) => /^Bearer (\S+)$/.exec(req.headers.get("authorization") ?? "")?.[1];

/** True only for the AWS schedule, which shares WATCH_TOKEN with the app. */
export function isScheduler(req: Request): boolean {
  const secret = process.env.WATCH_TOKEN;
  const token = bearer(req);
  return !!secret && !!token && timingSafeEqual(digest(token), digest(secret));
}
