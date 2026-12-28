import type { Metadata } from "next";
import { NAME } from "../../lib/brand.ts";
import { Sites } from "./sites.tsx";

export const metadata: Metadata = { title: `Client sites | ${NAME}` };

export default function Page() {
  return (
    <main className="desk">
      {process.env.AMPLIFY_BACKEND_URL ? <Sites /> : <p className="prose">Accounts aren’t set up on this copy. The free check on the home page still works.</p>}
    </main>
  );
}
