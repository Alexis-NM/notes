import type { Metadata } from "next";
import { Suspense } from "react";
import { Protections } from "@/components/workspace/Protections";
import { SecurityView } from "@/components/workspace/SecurityView";
import { currentSessionId, openSessions, recentLoginFailures } from "@/lib/db";
import { totpSecret } from "@/lib/totp";

export const metadata: Metadata = { title: "Sécurité" };

export default function SecurityPage() {
  return (
    <Suspense fallback={<SecurityView state={null} />}>
      <Security />
    </Suspense>
  );
}

async function Security() {
  const [sessions, current, failures] = await Promise.all([
    openSessions(),
    currentSessionId(),
    recentLoginFailures(),
  ]);
  return (
    <SecurityView state={{ current, sessions }}>
      <Protections failures={failures} twoFactor={totpSecret() !== null} />
    </SecurityView>
  );
}
