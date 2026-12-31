import type { Metadata } from "next";
import { UnoClient } from "./UnoClient";

export const metadata: Metadata = {
  title: "UNO — Maxwell Li",
  description: "Play UNO online, with people on your network, or against a bot.",
};

export default async function UnoPage({ searchParams }: PageProps<"/uno">) {
  const { room, error } = await searchParams;
  const code = typeof room === "string" && /^[a-z]{4}$/i.test(room) ? room.toUpperCase() : null;
  return (
    <UnoClient
      initial={code ? { kind: "room", code } : { kind: "menu" }}
      notice={error === "discord" ? "The Discord login did not work. Try again." : undefined}
    />
  );
}
