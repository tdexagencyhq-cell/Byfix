import { notFound } from "next/navigation";
import { DevKomponen } from "./DevKomponen";

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <DevKomponen />;
}
