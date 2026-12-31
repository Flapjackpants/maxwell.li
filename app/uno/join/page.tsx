import type { Metadata } from "next";
import { UnoClient } from "../UnoClient";

export const metadata: Metadata = {
  title: "Join UNO — Maxwell Li",
  description: "Public UNO matches you can join or watch right now.",
};

export default function JoinPage() {
  return <UnoClient initial={{ kind: "join" }} />;
}
