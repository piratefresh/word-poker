import { isHostedCode, isHostedId } from "@wordpoker/contracts";
import { Redirect, router, useLocalSearchParams } from "expo-router";

import { authClient } from "@/auth/client/auth-client";
import { HostForm } from "@/components/screens/lobby/hosted/host-form";
import { HostedDetail } from "@/components/screens/lobby/hosted/hosted-detail";
import { HostedList } from "@/components/screens/lobby/hosted/hosted-list";

export default function HostedRoute() {
  const { tableId, code, create } = useLocalSearchParams<{ tableId?: string; code?: string; create?: string }>();
  const { data } = authClient.useSession();
  if (process.env.EXPO_PUBLIC_HOSTED_TABLES !== "1" || data?.user.isAnonymous) return <Redirect href="/online" />;
  const back = () => router.canGoBack() ? router.back() : router.replace("/online");
  if (isHostedCode(code)) return <HostedDetail key={code} lookup={{ code }} back={back} />;
  if (isHostedId(tableId)) return <HostedDetail key={tableId} lookup={{ tableId }} back={back} />;
  if (create === "1") return (
    <HostForm back={back} scheduled={(id) => router.replace({ pathname: "/hosted", params: { tableId: id } })} />
  );
  return <HostedList back={back} />;
}
