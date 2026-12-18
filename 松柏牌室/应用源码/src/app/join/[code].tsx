import { Redirect, useLocalSearchParams } from "expo-router";
export default function JoinLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  return <Redirect href={{ pathname: "/", params: { code } }} />;
}
