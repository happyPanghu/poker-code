import { Redirect, useLocalSearchParams } from "expo-router";
export default function Index() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  return code ? (
    <Redirect
      href={{ pathname: "/flow/[view]", params: { view: "join", code } }}
    />
  ) : (
    <Redirect href="/play" />
  );
}
