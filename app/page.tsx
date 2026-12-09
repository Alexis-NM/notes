import { Scratch } from "@/components/Scratch";

/**
 * The public page, the same for everyone and static: the note is read from
 * the browser once there. Logged in, proxy.ts sends to the private notes.
 */
export default function Home() {
  return <Scratch />;
}
