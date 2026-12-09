import type { Metadata } from "next";
import { SimShell } from "@/components/sim/SimShell";

export const metadata: Metadata = {
  title: "BHUMESH · Field twin",
  description:
    "A 3D hardware twin of the field pole: soil, irrigation and animal deterrence driven by the same gateway the farmer app reads.",
};

export default function SimPage() {
  return <SimShell />;
}
